// Market context cards (other markets next to gold). Display only: never a signal, never used by the rules.
// No server-only imports: used by /api/bot/sync and by the browser (stream frames).
import type { ContextItem, ContextState } from "./types";

export const CONTEXT_MAX = 8; // cards (keep in sync with CONTEXT_MAX in backend/signal_bot.py)
export const LINE_MAX = 200; // points per line (the bot sends 96)
export const CONTEXT_STALE_SEC = 20 * 60; // older = bot offline: no cards (the bot syncs at least every 10 min)

// Markets the broker feed does not have (one lazy TradingView widget). Never USOI / BTC / USDX / WTI from the broker.
// TVC:DXY and TVC:US10Y (also TVC:TNX, CBOE:TNX) are not served in free TradingView embeds: they show "!" instead of a price.
export const TV_EXTRA = [
  { s: "CAPITALCOM:DXY", d: "US Dollar Index" },
  { s: "FRED:DGS10", d: "US 10Y yield (daily)" },
  { s: "TVC:USOIL", d: "Oil (WTI)" },
];

const LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9 &._-]{0,15}$/;
const TV_RE = /^[A-Z0-9_]{1,20}:[A-Z0-9_.!]{1,24}$/;
const STATES: readonly string[] = ["live", "closed", "bad"];

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** null / undefined -> null, positive number -> it, anything else -> undefined (invalid). */
const price = (v: unknown) => (v === undefined || v === null ? null : finite(v) && v > 0 ? v : undefined);

function item(v: unknown): ContextItem | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  if (typeof b.label !== "string" || !LABEL_RE.test(b.label)) return null;
  const tv = b.tv ?? null;
  if (tv !== null && !(typeof tv === "string" && TV_RE.test(tv))) return null;
  const bid = price(b.bid);
  const prev = price(b.prev);
  if (bid === undefined || prev === undefined) return null;
  if (!(Number.isInteger(b.digits) && (b.digits as number) >= 0 && (b.digits as number) <= 8)) return null;
  if (typeof b.state !== "string" || !STATES.includes(b.state)) return null;
  return { label: b.label, tv, bid, prev, digits: b.digits as number, state: b.state as ContextState };
}

/** 0..CONTEXT_MAX valid cards with unique labels; null when anything is invalid. */
export function contextItems(v: unknown): ContextItem[] | null {
  if (!Array.isArray(v) || v.length > CONTEXT_MAX) return null;
  const out: ContextItem[] = [];
  for (const x of v) {
    const it = item(x);
    if (!it || out.some((o) => o.label === it.label)) return null;
    out.push(it);
  }
  return out;
}

/** The bot's `context` field: { items, lines? }. Lines only for labels in items, 2..LINE_MAX positive numbers. */
export function contextInput(v: unknown): { items: ContextItem[]; lines: Record<string, number[]> | null } | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "bad context";
  const b = v as Record<string, unknown>;
  const items = contextItems(b.items);
  if (!items) return "bad context items";
  if (b.lines === undefined) return { items, lines: null };
  if (!b.lines || typeof b.lines !== "object" || Array.isArray(b.lines)) return "bad context lines";
  const lines: Record<string, number[]> = {};
  for (const [label, list] of Object.entries(b.lines as Record<string, unknown>)) {
    if (!items.some((i) => i.label === label)) return "context line without a card";
    if (!Array.isArray(list) || list.length < 2 || list.length > LINE_MAX || !list.every((n) => finite(n) && n > 0))
      return "bad context line";
    lines[label] = list as number[];
  }
  return { items, lines };
}
