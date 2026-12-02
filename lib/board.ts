// Assembling the board: who gets ranked, in what order, and what the
// dashboard is handed.
//
// The board always carries every watchlist slug: that coverage is the
// gate's hardest row and the reader's floor. Below the floor, the radar
// adds the strongest early candidates the snapshot holds — protocols that
// record no token and are independent launches in their own right, not a
// versioned pool, a wrapped or staked wrapper, or a product category that
// belongs to another protocol's token. Protocols whose token already
// trades are never ranked; they are priced by the market, and the
// dashboard sets them aside as the live comparison set.

import { farmPlan } from './plans.ts';
import { indexBySlug, recordsNoToken, type ProtocolRecord, type SnapshotDoc } from './snapshot.ts';
import { buildAnchors, categoryKey, priceProtocol, type AnchorTable, type PriceBreakdown, type PricingConstants, PRICING } from './valuation.ts';

/** How many early (below-floor) protocols the board adds to the watchlist. */
export const EARLY_LIMIT = 170;

/** How many live-token protocols the dashboard's comparison set carries. */
export const LIVE_LIMIT = 20;

/** Categories that are products of another protocol, not launches of their own. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** A name ending in a version marker: a later pool of an existing protocol. */
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name carrying wrapped, staked or staking as a whole word. */
const WRAPPER_NAME = /\b(wrapped|staked|staking)\b/i;

/** True when a protocol is an independent pre-token launch candidate. */
export function isLaunchCandidate(p: ProtocolRecord): boolean {
  if (!recordsNoToken(p)) return false;
  if (PRODUCT_CATEGORIES.has(p.category ?? '')) return false;
  if (VERSIONED_NAME.test(p.name)) return false;
  if (WRAPPER_NAME.test(p.name)) return false;
  return true;
}

/** One row of board.json, with the model's own working attached. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  breakdown: PriceBreakdown;
  why: string;
  farm_steps: string[];
}

/** A live-token protocol as the dashboard shows it: the market's own figures. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  mcap_per_tvl: number | null;
  change_7d: number | null;
}

/** A board row trimmed to what the page renders and recomputes from. */
export interface PageRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  anchor_multiple: number;
  momentum_factor: number;
  seasoning_factor: number;
  why: string;
  farm_steps: string[];
}

/** Everything the dashboard needs in one payload. */
export interface PageData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_label: string;
  pricing: PricingConstants;
  global_median: number;
  anchors: { category: string; live_peers: number; raw_median: number | null; anchor: number }[];
  counts: { protocols: number; watchlist: number; board: number; early: number; live: number };
  rows: PageRow[];
  live: LiveRow[];
}

/** A compact dollar label: $3.42B, $812M, $96K, $740. */
export function shortUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** Why this row sits where it sits, written from its own breakdown. */
export function explainRow(p: ProtocolRecord, b: PriceBreakdown, ageDays: number | null, impliedUsd: number, onWatchlist: boolean): string {
  const cat = categoryKey(p);
  const anchorText =
    b.anchorPeers > 0
      ? `${b.anchorPeers} live ${cat} peer${b.anchorPeers === 1 ? '' : 's'} trade at a median ${b.categoryMedian}x of TVL; shrunk toward the ${b.globalMedian}x global median, the anchor is ${b.anchorMultiple}x`
      : `no live ${cat} peer trades yet, so the anchor is the ${b.globalMedian}x global median`;
  const changeText = p.change7dPct === null ? '' : `${p.change7dPct > 0 ? '+' : ''}${Math.round(p.change7dPct * 100) / 100}%`;
  const momentumText =
    p.change7dPct === null
      ? 'no seven-day change is recorded, so momentum is neutral'
      : `a seven-day TVL change of ${changeText} gives a momentum factor of x${b.momentumFactor}`;
  const ageText =
    ageDays === null
      ? 'no listing date is recorded, so seasoning is the flat unknown-age rate'
      : `${ageDays} days tracked with no token gives a seasoning factor of x${b.seasoningFactor}`;
  const cover = onWatchlist ? 'Watchlist protocol (TVL at or above the floor, records no token). ' : 'Early find below the watchlist floor. ';
  return `${cover}${anchorText}: ${shortUsd(p.tvlUsd)} of TVL at that anchor, ${momentumText}, ${ageText}, and the launch discount give an implied ${shortUsd(impliedUsd)}.`;
}

/** Rank order: implied value first, then TVL, then slug for a stable order. */
function byRank(a: { implied: number; p: ProtocolRecord }, b: { implied: number; p: ProtocolRecord }): number {
  if (b.implied !== a.implied) return b.implied - a.implied;
  if (b.p.tvlUsd !== a.p.tvlUsd) return b.p.tvlUsd - a.p.tvlUsd;
  return a.p.slug < b.p.slug ? -1 : 1;
}

/** Build the ranked board and the anchor table it was priced with. */
export function buildBoard(doc: SnapshotDoc, pricing: PricingConstants = PRICING): { rows: BoardRow[]; anchors: AnchorTable } {
  const anchors = buildAnchors(doc, pricing);
  const index = indexBySlug(doc.protocols);
  const watch = new Set(doc.watchlist);
  const picked = new Map<string, ProtocolRecord>();
  for (const slug of doc.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) picked.set(slug, p);
  }
  const early = doc.protocols
    .filter((p) => !picked.has(p.slug) && isLaunchCandidate(p) && p.tvlUsd < doc.floorUsd)
    .map((p) => ({ p, implied: priceProtocol(p, doc.asOf, anchors, pricing).impliedUsd }))
    .sort(byRank)
    .slice(0, EARLY_LIMIT);
  for (const entry of early) picked.set(entry.p.slug, entry.p);

  const priced = [...picked.values()].map((p) => {
    const result = priceProtocol(p, doc.asOf, anchors, pricing);
    return { p, implied: result.impliedUsd, age: result.ageDays, breakdown: result.breakdown };
  });
  priced.sort(byRank);
  const rows = priced.map((entry, i) => ({
    rank: i + 1,
    slug: entry.p.slug,
    name: entry.p.name,
    category: entry.p.category,
    chains: entry.p.chains,
    tvl_usd: entry.p.tvlUsd,
    change_7d: entry.p.change7dPct,
    listed_at: entry.p.listedAt,
    on_watchlist: watch.has(entry.p.slug),
    age_days: entry.age,
    implied_value_usd: entry.implied,
    breakdown: entry.breakdown,
    why: explainRow(entry.p, entry.breakdown, entry.age, entry.implied, watch.has(entry.p.slug)),
    farm_steps: farmPlan(entry.p, entry.age),
  }));
  return { rows, anchors };
}

/** The live-token comparison set: the biggest trading tokens by market cap. */
export function buildLiveSet(doc: SnapshotDoc): LiveRow[] {
  return doc.protocols
    .filter((p) => !recordsNoToken(p) && p.mcapUsd !== null && p.mcapUsd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcapUsd ?? 0) - (a.mcapUsd ?? 0) || b.tvlUsd - a.tvlUsd)
    .slice(0, LIVE_LIMIT)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvlUsd,
      mcap_usd: p.mcapUsd!,
      mcap_per_tvl: p.tvlUsd > 0 ? Math.round((p.mcapUsd! / p.tvlUsd) * 10_000) / 10_000 : null,
      change_7d: p.change7dPct,
    }));
}

/** The dashboard payload: page rows, live set, anchors and the model itself. */
export function buildPageData(doc: SnapshotDoc, rows: BoardRow[], anchors: AnchorTable, live: LiveRow[], pricing: PricingConstants = PRICING): PageData {
  const onBoard = new Set(rows.map((r) => (r.category === null || r.category === '' ? 'Uncategorized' : r.category)));
  const anchorRows = [...anchors.byCategory.values()]
    .filter((a) => onBoard.has(a.category))
    .sort((a, b) => b.livePeers - a.livePeers || (a.category < b.category ? -1 : 1))
    .map((a) => ({ category: a.category, live_peers: a.livePeers, raw_median: a.rawMedian, anchor: a.anchor }));
  return {
    as_of: doc.asOf,
    source: doc.sourceLine,
    floor_usd: doc.floorUsd,
    model_label: 'peer-anchor v1',
    pricing,
    global_median: anchors.globalMedian,
    anchors: anchorRows,
    counts: {
      protocols: doc.protocols.length,
      watchlist: doc.watchlist.length,
      board: rows.length,
      early: rows.filter((r) => !r.on_watchlist).length,
      live: live.length,
    },
    rows: rows.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      age_days: r.age_days,
      on_watchlist: r.on_watchlist,
      implied_value_usd: r.implied_value_usd,
      anchor_multiple: r.breakdown.anchorMultiple,
      momentum_factor: r.breakdown.momentumFactor,
      seasoning_factor: r.breakdown.seasoningFactor,
      why: r.why,
      farm_steps: r.farm_steps,
    })),
    live,
  };
}

/** data.js: the payload as one script the static page loads beside itself. */
export function pageDataScript(data: PageData): string {
  return `window.LAUNCH_RADAR=${JSON.stringify(data)};\n`;
}

/**
 * The board checked against the gate's shape before anything is written:
 * coverage, ranks, order, distinct values and farm-step bounds. Returns a
 * description of the first problem, or null when the board is sound.
 */
export function boardProblem(rows: BoardRow[], doc: SnapshotDoc): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100..4000`;
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
  }
  for (const slug of doc.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  const ordered = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i]!.rank !== i + 1) return `rank ${i + 1} is held by ${ordered[i]!.slug} with rank ${ordered[i]!.rank}`;
    if (i > 0 && ordered[i]!.implied_value_usd > ordered[i - 1]!.implied_value_usd) {
      return `row ${ordered[i]!.slug} outranks the row above it on implied value`;
    }
  }
  if (rows.length >= 2 && rows.every((r) => r.implied_value_usd === rows[0]!.implied_value_usd)) {
    return 'every row carries the same implied value: not a ranking';
  }
  for (const row of rows) {
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > 100_000_000_000_000) {
      return `${row.slug} carries implied value ${row.implied_value_usd}`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug} has ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `${row.slug} has a farm step of ${len} characters`;
    }
  }
  return null;
}
