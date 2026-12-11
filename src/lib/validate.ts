import { TFS } from "./settings";
import type { Candle, ChartZone, ChartZones } from "./types";

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Optional email: null when empty, false when invalid, else trimmed + lower-case. */
export function cleanEmail(v: unknown): string | null | false {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return false;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (s.length > 254 || !EMAIL_RE.test(s)) return false;
  return s;
}

export function isRowId(v: string): boolean {
  return /^[1-9]\d{0,17}$/.test(v);
}

// ------------------------------------------------- bot payloads (chart data)
// Shared by /api/bot/sync and the older single-purpose routes, so both check exactly the same way.

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isTf = (v: string) => (TFS as readonly string[]).includes(v);

export function isCandle(c: unknown): c is Candle {
  return Array.isArray(c) && c.length === 5 && c.every(finite);
}

/** 1..max candles, each [time, open, high, low, close]; null when invalid. */
export function candleList(v: unknown, max: number): Candle[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > max || !v.every(isCandle)) return null;
  return v as Candle[];
}

/** { tf: candles } with known timeframes only; null when invalid. */
export function candlesByTf(v: unknown, max: number): Record<string, Candle[]> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > TFS.length) return null;
  const out: Record<string, Candle[]> = {};
  for (const [tf, list] of entries) {
    const c = isTf(tf) ? candleList(list, max) : null;
    if (!c) return null;
    out[tf] = c;
  }
  return out;
}

const MAX_ZONES_PER_MODE = 20;

/** [kind, dir, low, high, born] with kind OB/FVG, dir ±1, low <= high. */
function zoneList(v: unknown): ChartZone[] | null {
  if (!Array.isArray(v) || v.length > MAX_ZONES_PER_MODE) return null;
  const out: ChartZone[] = [];
  for (const z of v) {
    if (!Array.isArray(z) || z.length !== 5) return null;
    const [kind, dir, lo, hi, born] = z as unknown[];
    if (kind !== "OB" && kind !== "FVG") return null;
    if (dir !== 1 && dir !== -1) return null;
    if (!finite(lo) || !finite(hi) || lo > hi || !finite(born) || born <= 0) return null;
    out.push([kind, dir, lo, hi, Math.round(born)]);
  }
  return out;
}

export function chartZones(v: unknown): ChartZones | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const z = v as Record<string, unknown>;
  const swing = zoneList(z.swing ?? []);
  const scalping = zoneList(z.scalping ?? []);
  return swing && scalping ? { swing, scalping } : null;
}

export interface LiveInput {
  bid: number | null;
  ask: number | null;
  time: number | null;
  bars: Record<string, Candle[]>;
}

/**
 * Live price: bid/ask (positive or null), broker time (positive integer or null) and the newest candles per
 * timeframe. A bar may be one candle (older bot) or a list of up to 5 (forming candle last). Error text or data.
 */
export function liveInput(v: unknown): LiveInput | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "bad live data";
  const b = v as Record<string, unknown>;
  const price = (x: unknown) => x === undefined || x === null ? null : finite(x) && x > 0 ? x : undefined;
  const bid = price(b.bid);
  const ask = price(b.ask);
  if (bid === undefined || ask === undefined) return "bid/ask must be positive numbers or null";
  const time = b.time ?? null;
  if (time !== null && !(Number.isInteger(time) && (time as number) > 0)) return "time must be a positive integer or null";
  if (!b.bars || typeof b.bars !== "object" || Array.isArray(b.bars)) return "bars must be an object";
  const entries = Object.entries(b.bars as Record<string, unknown>);
  if (entries.length > TFS.length) return "too many timeframes";
  const bars: Record<string, Candle[]> = {};
  for (const [tf, c] of entries) {
    if (!isTf(tf)) return "bad timeframe";
    const list = isCandle(c) ? [c] : candleList(c, 5);
    if (!list) return "each bar must be [time, open, high, low, close]";
    bars[tf] = list;
  }
  return { bid, ask, time: time as number | null, bars };
}
