import type { Candle } from "./types";

/**
 * Smart-money map of the chart, found on the candles of the timeframe that is OPEN on the chart (client-safe, pure).
 * Display only: the bot's signals and its zone filter use their own M15 rules (backend/smc_zones.py).
 * Closed candles only. A swing is used once SWING_N candles after it have closed, so nothing is ever redrawn earlier.
 */
const SWING_N = 5; // a swing is the highest / lowest of 5 candles on each side
const OB_SCAN = 10; // candles to look back from a structure break for the order block
const FVG_MIN_ATR = 0.3;
const DISP_BODY = 1.2; // the candle that leaves a gap: body >= 1.2 x the average of the 10 before it
const SWEEP_MIN_ATR = 0.05;
const RANGE_BARS = 96; // dealing range and sweeps: swings of the last 96 candles
const RANGE_MIN_ATR = 3;
const PER_SIDE = 2; // zones drawn on each side of the price
const CONFIRM_BARS = 6; // candles, from the first touch on, in which a close back out of the zone counts

export type Dir = 1 | -1;
export type ZoneKind = "OB" | "FVG";
export interface SmcZone {
  kind: ZoneKind; dir: Dir; lo: number; hi: number;
  from: number; born: number; // candle times
  touched?: number; confirmed?: number; // candle index of the first touch / of the close back out of the zone
}
export interface SmcBreak { dir: Dir; choch: boolean; level: number; from: number; at: number }
export interface SmcSweep { dir: Dir; level: number; tip: number; from: number; at: number } // dir 1 = below a low (bullish)
export interface SmcRange { hi: number; lo: number; eq: number; from: number }
export interface SmcMap {
  zones: SmcZone[]; // price has not traded to the middle yet; newest last
  breaks: SmcBreak[];
  sweeps: SmcSweep[];
  range: SmcRange | null;
  trend: Dir | 0; // direction of the last structure break
  atr: number;
  last: number; // index of the newest closed candle
}

export const mid = (z: { lo: number; hi: number }) => (z.lo + z.hi) / 2;

/** A zone is used once price has traded to its middle (a close or gap through it always does that too). */
export const isUsed = (z: SmcZone, low: number, high: number) => (z.dir === 1 ? low <= mid(z) : high >= mid(z));

/** The side price comes back to first. */
export const edge = (z: SmcZone) => (z.dir === 1 ? z.hi : z.lo);
const inZone = (z: SmcZone, low: number, high: number) => (z.dir === 1 ? low <= z.hi : high >= z.lo);

export function buildSmc(k: Candle[]): SmcMap | null {
  const N = k.length;
  if (N < 60) return null;
  const T = 0, O = 1, H = 2, L = 3, C = 4;
  const breaks: SmcBreak[] = [];
  const sweeps: SmcSweep[] = [];
  const swings: { i: number; dir: Dir; p: number }[] = [];
  const usedOb = new Set<string>();
  let zones: SmcZone[] = [];
  let highs: { i: number; p: number }[] = []; // known swings no candle has closed beyond, oldest first
  let lows: { i: number; p: number }[] = [];
  let trend: Dir | 0 = 0;
  let atr = k[0][H] - k[0][L];

  /** Strictly beyond the candles before, beyond or equal to those after: the first of two equal highs is the swing. */
  const isSwing = (i: number, d: Dir) => {
    if (i < SWING_N) return false;
    const v = (x: number) => (d === 1 ? k[x][H] : -k[x][L]);
    for (let s = 1; s <= SWING_N; s++) if (v(i) <= v(i - s) || v(i) < v(i + s)) return false;
    return true;
  };

  for (let j = 1; j < N; j++) {
    const c = k[j];
    atr += (Math.max(c[H], k[j - 1][C]) - Math.min(c[L], k[j - 1][C]) - atr) / 14;
    zones = zones.filter((z) => !isUsed(z, c[L], c[H]));
    for (const z of zones) {
      if (z.touched === undefined && inZone(z, c[L], c[H])) z.touched = j;
      if (z.touched !== undefined && z.confirmed === undefined && j - z.touched < CONFIRM_BARS
        && (c[C] - edge(z)) * z.dir > 0 && (c[C] - c[O]) * z.dir > 0) z.confirmed = j;
    }

    const i = j - 1 - SWING_N; // known before this candle opened
    if (isSwing(i, 1)) { highs.push({ i, p: k[i][H] }); swings.push({ i, dir: 1, p: k[i][H] }); }
    if (isSwing(i, -1)) { lows.push({ i, p: k[i][L] }); swings.push({ i, dir: -1, p: k[i][L] }); }

    // structure: a CLOSE beyond the latest unbroken swing
    const top = highs[highs.length - 1];
    const bot = lows[lows.length - 1];
    const d: Dir | 0 = top && c[C] > top.p ? 1 : bot && c[C] < bot.p ? -1 : 0;
    if (d) {
      const s = d === 1 ? top : bot;
      breaks.push({ dir: d, choch: trend === -d, level: s.p, from: k[s.i][T], at: c[T] });
      trend = d;
      // order block: the last opposite candle before the break, when the break closed beyond its far side
      for (let x = j - 1; x >= Math.max(0, j - OB_SCAN); x--) {
        if (d === 1 ? k[x][C] >= k[x][O] : k[x][C] <= k[x][O]) continue;
        const id = `${x}:${d}`;
        if (!usedOb.has(id) && (d === 1 ? c[C] > k[x][H] : c[C] < k[x][L])) {
          usedOb.add(id);
          zones.push({ kind: "OB", dir: d, lo: k[x][L], hi: k[x][H], from: k[x][T], born: c[T] });
        }
        break;
      }
    }

    // sweep: the wick goes beyond an unbroken swing, the close comes back
    highs = highs.filter((s) => c[C] <= s.p);
    lows = lows.filter((s) => c[C] >= s.p);
    const pen = SWEEP_MIN_ATR * atr;
    const lowHit = lows.filter((s) => j - s.i < RANGE_BARS && c[L] < s.p - pen && c[C] > s.p).pop();
    const highHit = highs.filter((s) => j - s.i < RANGE_BARS && c[H] > s.p + pen && c[C] < s.p).pop();
    if (lowHit) sweeps.push({ dir: 1, level: lowHit.p, tip: c[L], from: k[lowHit.i][T], at: c[T] });
    if (highHit) sweeps.push({ dir: -1, level: highHit.p, tip: c[H], from: k[highHit.i][T], at: c[T] });

    // fair value gap: three candles whose outer wicks do not overlap, left by a strong middle candle
    if (j >= 12) {
      const a = k[j - 2], m = k[j - 1];
      let avg = 0;
      for (let x = j - 11; x < j - 1; x++) avg += Math.abs(k[x][C] - k[x][O]) / 10;
      const g: Dir | 0 = a[H] < c[L] ? 1 : a[L] > c[H] ? -1 : 0;
      const [lo, hi] = g === 1 ? [a[H], c[L]] : [c[H], a[L]];
      if (g && hi - lo >= FVG_MIN_ATR * atr && (m[C] - m[O]) * g >= DISP_BODY * avg)
        zones.push({ kind: "FVG", dir: g, lo, hi, from: m[T], born: c[T] });
    }
  }

  // dealing range: highest and lowest known swing of the last 96 candles
  const known = swings.filter((s) => s.i >= N - RANGE_BARS);
  let range: SmcRange | null = null;
  const his = known.filter((s) => s.dir === 1).sort((a, b) => b.p - a.p);
  const los = known.filter((s) => s.dir === -1).sort((a, b) => a.p - b.p);
  if (his[0] && los[0] && his[0].p - los[0].p >= RANGE_MIN_ATR * atr)
    range = { hi: his[0].p, lo: los[0].p, eq: (his[0].p + los[0].p) / 2, from: k[Math.min(his[0].i, los[0].i)][T] };
  return { zones, breaks, sweeps, range, trend, atr, last: N - 1 };
}

export interface ShownZone extends SmcZone { label: string }

/** The few zones worth drawing: overlapping ones become one box, then the nearest PER_SIDE on each side of the price. */
export function pickZones(map: SmcMap, kinds: ZoneKind[], price: number, low = price, high = price): ShownZone[] {
  const out: ShownZone[] = [];
  const gap = (z: SmcZone) => (z.dir === 1 ? price - z.hi : z.lo - price);
  for (const dir of [1, -1] as const) {
    const kept: ShownZone[] = [];
    // order blocks first, then the newest: an overlapping gap is named on the block's box instead of drawn again
    const all = map.zones
      .filter((z) => z.dir === dir && kinds.includes(z.kind) && !isUsed(z, low, high))
      .sort((a, b) => (a.kind === b.kind ? b.born - a.born : a.kind === "OB" ? -1 : 1));
    for (const z of all) {
      const over = kept.find((x) => x.lo <= z.hi && x.hi >= z.lo);
      if (!over) kept.push({ ...z, label: z.kind });
      else if (over.kind !== z.kind) over.label = "OB + FVG";
    }
    out.push(...kept.sort((a, b) => gap(a) - gap(b)).slice(0, PER_SIDE));
  }
  return out;
}

/** wait = price has not come back yet, inside = touched, no confirming close yet, confirmed = the last candle closed back out. */
export interface FillIdea { dir: Dir; zone: ShownZone; state: "wait" | "inside" | "confirmed" }

/**
 * Where an order would make sense by these rules: the nearest unused zone in the direction of the structure, in discount
 * for a buy or premium for a sell, entered only after a candle closes back out of it. Each zone is offered once.
 * Tested on 2023-11 to 2026-03 and NOT shown to be profitable, so the page shows it to admins only.
 */
export function fillIdea(map: SmcMap, price: number, low = price, high = price): FillIdea | null {
  const { trend, range, last } = map;
  if (!trend || !range) return null;
  for (const zone of pickZones(map, ["OB", "FVG"], price, low, high)) {
    if (zone.dir !== trend || (range.eq - mid(zone)) * trend <= 0) continue;
    if (zone.confirmed === last) return { dir: trend, zone, state: "confirmed" };
    if (zone.confirmed !== undefined) continue;
    if (zone.touched === undefined) return { dir: trend, zone, state: inZone(zone, low, high) ? "inside" : "wait" };
    if (last - zone.touched < CONFIRM_BARS - 1) return { dir: trend, zone, state: "inside" };
  }
  return null;
}
