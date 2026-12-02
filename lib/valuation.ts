// The pricing model: what a launch would be worth if the market priced a
// protocol the way it already prices its live peers.
//
// The model reads only the snapshot's own figures. No protocol name is ever
// looked up or special-cased; the same arithmetic prices every row.
//
//   anchor multiple  For each category, take every protocol whose token
//                    already trades (it carries a market cap) and form the
//                    ratio market cap / TVL: the price the market pays for
//                    one dollar of that kind of protocol's TVL. The
//                    category's anchor is the median of its ratios,
//                    shrunk toward the all-protocol median with a phantom
//                    weight of SHRINK_WEIGHT extra peers, so a category
//                    with one lucky peer cannot outshout one with fifty.
//                    Anchors are clamped to [ANCHOR_MIN, ANCHOR_MAX]. A
//                    category with no live peer inherits the global median.
//   base value       TVL x anchor multiple.
//   momentum         A protocol gaining TVL is gaining the users a launch
//                    would monetise, so the base moves by the seven-day
//                    change, clamped to [-40%, +80%], times MOMENTUM_WEIGHT.
//                    An unreported change is neutral, never a penalty.
//   seasoning        A protocol that has run longer with no token has both
//                    a proven product and a longer wait behind it: the
//                    factor climbs from SEASONING_BASE to
//                    SEASONING_BASE + SEASONING_SPAN across SEASONING_DAYS
//                    days of age. An unknown listing date gets
//                    SEASONING_UNKNOWN, between the two ends.
//   launch discount  A token that does not trade yet carries launch and
//                    liquidity risk its live peers have already shed, so
//                    the estimate is multiplied by LAUNCH_DISCOUNT.
//
//   implied = max(1, round(TVL x anchor x momentum x seasoning x discount))
//
// Every multiplier is rounded to four decimals before it prices anything,
// so the dashboard can recompute each row from the published breakdown and
// land on the same dollar.

import { ageInDays, recordsNoToken, type ProtocolRecord, type SnapshotDoc } from './snapshot.ts';

/** The model's constants, published to the dashboard so it can show them. */
export interface PricingConstants {
  shrinkWeight: number;
  anchorMin: number;
  anchorMax: number;
  momentumWeight: number;
  momentumFloorPct: number;
  momentumCapPct: number;
  seasoningBase: number;
  seasoningSpan: number;
  seasoningDays: number;
  seasoningUnknown: number;
  launchDiscount: number;
}

export const PRICING: PricingConstants = {
  shrinkWeight: 8,
  anchorMin: 0.02,
  anchorMax: 1.6,
  momentumWeight: 0.3,
  momentumFloorPct: -40,
  momentumCapPct: 80,
  seasoningBase: 0.8,
  seasoningSpan: 0.25,
  seasoningDays: 900,
  seasoningUnknown: 0.88,
  launchDiscount: 0.82,
};

/** The label the dashboard prints for this model. */
export const MODEL_LABEL = 'peer-anchor v1';

/** One category's anchor: live peer count, raw median ratio, shrunk anchor. */
export interface CategoryAnchor {
  category: string;
  livePeers: number;
  rawMedian: number | null;
  anchor: number;
}

/** The full anchor table plus the global median every shrink leans on. */
export interface AnchorTable {
  globalMedian: number;
  byCategory: Map<string, CategoryAnchor>;
}

/** The arithmetic behind one row's implied value, published for checking. */
export interface PriceBreakdown {
  anchorMultiple: number;
  anchorPeers: number;
  categoryMedian: number | null;
  globalMedian: number;
  momentumPct: number;
  momentumFactor: number;
  seasoningFactor: number;
}

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The middle value of a list, or the mean of the two middle values. */
function medianOf(values: number[]): number {
  const ordered = [...values].sort((a, b) => a - b);
  const half = Math.floor(ordered.length / 2);
  if (ordered.length % 2 === 1) return ordered[half]!;
  return (ordered[half - 1]! + ordered[half]!) / 2;
}

/** The category key a protocol is priced under; null reads as Uncategorized. */
export function categoryKey(p: ProtocolRecord): string {
  return p.category === null || p.category === '' ? 'Uncategorized' : p.category;
}

/**
 * Build the anchor table from the snapshot's live-token protocols. A
 * protocol counts as live evidence when it carries a positive market cap
 * and positive TVL; everything else is a subject to price, not a witness.
 */
export function buildAnchors(doc: SnapshotDoc, pricing: PricingConstants = PRICING): AnchorTable {
  const ratiosByCategory = new Map<string, number[]>();
  const everyRatio: number[] = [];
  for (const p of doc.protocols) {
    if (recordsNoToken(p)) continue;
    if (p.mcapUsd === null || p.mcapUsd <= 0 || p.tvlUsd <= 0) continue;
    const ratio = p.mcapUsd / p.tvlUsd;
    everyRatio.push(ratio);
    const key = categoryKey(p);
    const bucket = ratiosByCategory.get(key);
    if (bucket === undefined) ratiosByCategory.set(key, [ratio]);
    else bucket.push(ratio);
  }
  const globalMedian = everyRatio.length > 0 ? medianOf(everyRatio) : 0.25;
  const byCategory = new Map<string, CategoryAnchor>();
  for (const [category, ratios] of ratiosByCategory) {
    const raw = medianOf(ratios);
    const n = ratios.length;
    const shrunk = (n * raw + pricing.shrinkWeight * globalMedian) / (n + pricing.shrinkWeight);
    byCategory.set(category, {
      category,
      livePeers: n,
      rawMedian: round4(raw),
      anchor: round4(clamp(shrunk, pricing.anchorMin, pricing.anchorMax)),
    });
  }
  return { globalMedian: round4(globalMedian), byCategory };
}

/** The anchor one protocol is priced with: its category's, or the global fallback. */
export function anchorFor(p: ProtocolRecord, table: AnchorTable): CategoryAnchor {
  const key = categoryKey(p);
  const found = table.byCategory.get(key);
  if (found !== undefined) return found;
  return { category: key, livePeers: 0, rawMedian: null, anchor: table.globalMedian };
}

/** The momentum factor for a seven-day change: clamped, weighted, rounded. */
export function momentumFactor(change7dPct: number | null, pricing: PricingConstants = PRICING): { pct: number; factor: number } {
  const pct = change7dPct === null ? 0 : clamp(change7dPct, pricing.momentumFloorPct, pricing.momentumCapPct);
  return { pct, factor: round4(1 + (pct / 100) * pricing.momentumWeight) };
}

/** The seasoning factor for an age in days; null age gets the unknown rate. */
export function seasoningFactor(ageDays: number | null, pricing: PricingConstants = PRICING): number {
  if (ageDays === null) return pricing.seasoningUnknown;
  const share = clamp(ageDays, 0, pricing.seasoningDays) / pricing.seasoningDays;
  return round4(pricing.seasoningBase + share * pricing.seasoningSpan);
}

/** Price one protocol: its implied value and the breakdown that produced it. */
export function priceProtocol(
  p: ProtocolRecord,
  asOf: string,
  table: AnchorTable,
  pricing: PricingConstants = PRICING,
): { impliedUsd: number; ageDays: number | null; breakdown: PriceBreakdown } {
  const anchor = anchorFor(p, table);
  const momentum = momentumFactor(p.change7dPct, pricing);
  const age = ageInDays(asOf, p.listedAt);
  const seasoning = seasoningFactor(age, pricing);
  const raw = p.tvlUsd * anchor.anchor * momentum.factor * seasoning * pricing.launchDiscount;
  return {
    impliedUsd: Math.max(1, Math.round(raw)),
    ageDays: age,
    breakdown: {
      anchorMultiple: anchor.anchor,
      anchorPeers: anchor.livePeers,
      categoryMedian: anchor.rawMedian,
      globalMedian: table.globalMedian,
      momentumPct: momentum.pct,
      momentumFactor: momentum.factor,
      seasoningFactor: seasoning,
    },
  };
}
