// Reading the sealed snapshot.
//
// The snapshot is the one input this program ever sees: a frozen DefiLlama
// extract holding every protocol at or above $5M of TVL, plus the house's
// watchlist of large protocols that record no token yet. This module turns
// the file's text into typed records and refuses anything that is not the
// shape the rest of the program scores. Nothing here ranks or prices: it
// only reads, checks and measures ages.

/** One protocol, exactly the ten fields the snapshot carries. */
export interface ProtocolRecord {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvlUsd: number;
  change7dPct: number | null;
  mcapUsd: number | null;
  listedAt: string | null;
  geckoId: string | null;
  symbol: string | null;
}

/** The whole snapshot document, with the wire names translated to ours. */
export interface SnapshotDoc {
  asOf: string;
  sourceLine: string;
  floorUsd: number;
  protocols: ProtocolRecord[];
  watchlist: string[];
}

/** Raised when the snapshot is not a document this program can score. */
export class SnapshotShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotShapeError';
  }
}

const MS_PER_DAY = 86_400_000;

/** A value that is a finite number, else null. */
function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A value that is a string, else null. */
function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Translate one raw protocol object, field by field, or fail loudly. */
function readProtocol(raw: unknown, position: number): ProtocolRecord {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotShapeError(`protocol ${position} is not an object`);
  }
  const fields = raw as Record<string, unknown>;
  if (typeof fields.slug !== 'string' || fields.slug.length === 0) {
    throw new SnapshotShapeError(`protocol ${position} has no slug`);
  }
  if (typeof fields.name !== 'string' || fields.name.length === 0) {
    throw new SnapshotShapeError(`protocol ${position} (${fields.slug}) has no name`);
  }
  const tvl = numberOrNull(fields.tvl_usd);
  if (tvl === null) {
    throw new SnapshotShapeError(`protocol ${position} (${fields.slug}) has no TVL`);
  }
  const chainList: string[] = [];
  if (Array.isArray(fields.chains)) {
    for (const entry of fields.chains) {
      if (typeof entry === 'string') chainList.push(entry);
    }
  }
  return {
    slug: fields.slug,
    name: fields.name,
    category: stringOrNull(fields.category),
    chains: chainList,
    tvlUsd: tvl,
    change7dPct: numberOrNull(fields.change_7d),
    mcapUsd: numberOrNull(fields.mcap_usd),
    listedAt: stringOrNull(fields.listed_at),
    geckoId: stringOrNull(fields.gecko_id),
    symbol: stringOrNull(fields.symbol),
  };
}

/** Parse the snapshot file's text into a SnapshotDoc. */
export function parseSnapshotDoc(text: string): SnapshotDoc {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SnapshotShapeError('snapshot is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SnapshotShapeError('snapshot is not a JSON object');
  }
  const doc = parsed as Record<string, unknown>;
  if (typeof doc.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.as_of)) {
    throw new SnapshotShapeError('snapshot carries no as_of date');
  }
  if (typeof doc.source !== 'string' || doc.source.length === 0) {
    throw new SnapshotShapeError('snapshot carries no source line');
  }
  const floor = numberOrNull(doc.floor_usd);
  if (floor === null || floor <= 0) {
    throw new SnapshotShapeError('snapshot carries no usable floor_usd');
  }
  if (!Array.isArray(doc.protocols)) {
    throw new SnapshotShapeError('snapshot carries no protocols array');
  }
  if (!Array.isArray(doc.watchlist)) {
    throw new SnapshotShapeError('snapshot carries no watchlist array');
  }
  const watchlist: string[] = [];
  for (const slug of doc.watchlist) {
    if (typeof slug !== 'string') {
      throw new SnapshotShapeError('watchlist holds a non-string entry');
    }
    watchlist.push(slug);
  }
  return {
    asOf: doc.as_of,
    sourceLine: doc.source,
    floorUsd: floor,
    protocols: doc.protocols.map((raw, i) => readProtocol(raw, i)),
    watchlist,
  };
}

/**
 * Whole days between the day DefiLlama began tracking a protocol and the
 * snapshot's own date. Null when either date is missing or unparseable;
 * never negative, because a listing dated after the fetch is a data quirk,
 * not negative age.
 */
export function ageInDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const end = Date.parse(`${asOf}T00:00:00Z`);
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isFinite(start)) return null;
  const days = Math.floor((end - start) / MS_PER_DAY);
  return days < 0 ? 0 : days;
}

/** True when the record shows no token: no market cap, no gecko id, no symbol. */
export function recordsNoToken(p: ProtocolRecord): boolean {
  return p.mcapUsd === null && p.geckoId === null && p.symbol === null;
}

/** A protocol by slug, or undefined when the snapshot does not carry it. */
export function indexBySlug(protocols: ProtocolRecord[]): Map<string, ProtocolRecord> {
  const index = new Map<string, ProtocolRecord>();
  for (const p of protocols) index.set(p.slug, p);
  return index;
}
