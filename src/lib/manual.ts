// Rules for signals an admin sends by hand. Pure module: the form, the API route and the tests share it.
// The bot checks everything again against its own live price: keep in sync with MANUAL_* in backend/signal_bot.py.
import type { Mode, OrderType } from "./types";

export type Side = "BUY" | "SELL";

export const MANUAL = {
  perHour: 5, // signals per admin per hour (refused and timed-out ones do not count)
  queueSec: 180, // not picked up by the bot within this time: expired, never sent
  maxMove: 1.0, // the bot refuses when the price moved more than this since Send
  minRR: 0.5,
  maxRR: 10,
  descriptionMax: 300,
  minDist: 0.5, // limit: entry at least this far from the live price (the bot also applies the broker's stops level)
  maxDist: 20, // limit: typo guard
} as const;

/** Limit "valid for" in minutes; 0 = until the daily session ends. The weekend close always ends a pending limit. */
export const VALID_MIN = [30, 60, 240, 0] as const;
export const defaultValid = (mode: Mode): number => (mode === "swing" ? 240 : 60);

export interface ManualInput {
  mode: Mode;
  side: Side;
  order_type: OrderType;
  price: number; // the live price the admin saw at Send (ask for BUY, bid for SELL)
  entry: number; // limit: the price asked for; market: same as `price`
  valid_min: number | null; // limit only
  sl: number;
  tp: number;
  description: string | null; // the confirmation, shown to subscribers (Telegram + website)
  key: string; // idempotency key: one per confirmed send
}

/** One line of plain text, or null when empty. */
export const cleanDescription = (v: string): string | null => v.replace(/[\s\p{Cc}]+/gu, " ").trim() || null;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Reward:risk of a signal at this entry, or what is wrong with the levels. */
export function checkLevels(side: Side, entry: number, sl: number, tp: number): { rr: number } | { error: string } {
  const dir = side === "BUY" ? 1 : -1;
  if (dir * (entry - sl) <= 0) return { error: `Stop loss must be ${side === "BUY" ? "below" : "above"} the entry` };
  if (dir * (tp - entry) <= 0) return { error: `Take profit must be ${side === "BUY" ? "above" : "below"} the entry` };
  const rr = round2(Math.abs(tp - entry) / Math.abs(entry - sl));
  if (rr < MANUAL.minRR || rr > MANUAL.maxRR) {
    return { error: `Reward:risk is 1:${rr}. Allowed: 1:${MANUAL.minRR} to 1:${MANUAL.maxRR}` };
  }
  return { rr };
}

/** Distance of a limit entry from the live price, or why it can't be a limit. `price` = ask for BUY, bid for SELL. */
export function checkLimit(side: Side, price: number, entry: number): { dist: number } | { error: string } {
  const dist = round2(side === "BUY" ? price - entry : entry - price);
  if (dist <= 0) return { error: `A ${side} LIMIT must be ${side === "BUY" ? "below" : "above"} the live price. It would fill now: use Market` };
  if (dist < MANUAL.minDist) return { error: `Entry is only ${dist.toFixed(2)} from the price (minimum ${MANUAL.minDist.toFixed(2)}). Use Market` };
  if (dist > MANUAL.maxDist) return { error: `Entry is ${dist.toFixed(2)} from the price (maximum ${MANUAL.maxDist.toFixed(2)})` };
  return { dist };
}

const price = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1_000_000;

/** Validates the request body field by field. Error text or clean data. */
export function manualInput(v: unknown): ManualInput | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "invalid JSON body";
  const b = v as Record<string, unknown>;
  if (b.mode !== "swing" && b.mode !== "scalping") return "bad mode";
  if (b.side !== "BUY" && b.side !== "SELL") return "bad side";
  if (!price(b.price) || !price(b.sl) || !price(b.tp)) return "price, sl and tp must be positive numbers";
  if (typeof b.key !== "string" || !/^[A-Za-z0-9-]{16,64}$/.test(b.key)) return "bad key";
  if (b.description !== undefined && b.description !== null
    && (typeof b.description !== "string" || b.description.length > MANUAL.descriptionMax)) {
    return `description must be text of at most ${MANUAL.descriptionMax} characters`;
  }
  if (b.order_type !== "market" && b.order_type !== "limit") return "bad order_type";
  const limit = b.order_type === "limit";
  if (limit && !price(b.entry)) return "entry must be a positive number";
  if (limit && !(VALID_MIN as readonly unknown[]).includes(b.valid_min)) return "bad valid_min";
  const input: ManualInput = {
    mode: b.mode, side: b.side, order_type: b.order_type, price: round2(b.price), sl: round2(b.sl), tp: round2(b.tp),
    entry: round2((limit ? b.entry : b.price) as number), valid_min: limit ? (b.valid_min as number) : null,
    description: typeof b.description === "string" ? cleanDescription(b.description) : null, key: b.key,
  };
  const place = limit ? checkLimit(input.side, input.price, input.entry) : null;
  if (place && "error" in place) return place.error;
  const levels = checkLevels(input.side, input.entry, input.sl, input.tp);
  return "error" in levels ? levels.error : input;
}

/** Same form as the bot's ids. Never on a full minute: the bot's own ids always are, so the two cannot collide. */
export function manualId(mode: Mode, tf: string, now = Date.now()): string {
  const s = Math.floor(now / 1000);
  return `${mode}-XAUUSD-${tf}-${s % 60 === 0 ? s + 1 : s}`;
}

/** A number as Python prints it (2650 -> "2650.0"), so the preview equals the real message. */
const py = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** When a limit placed now ends: the bot decides, this is the same rule for the preview. Epoch ms. */
export function validUntil(validMin: number, sessionEndUtc: number, now = Date.now()): number {
  const d = new Date(now);
  const at = (days: number, hour: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, hour);
  let end = now + validMin * 60_000;
  if (validMin === 0) {
    end = at(0, sessionEndUtc % 24);
    if (end <= now) end = at(1, sessionEndUtc % 24);
  }
  const day = d.getUTCDay(); // 0 = Sunday
  return Math.min(end, at(day === 6 ? -1 : 5 - day, 21)); // Friday 21:00 UTC: weekend
}

/** The Telegram message subscribers get. Keep in sync with format_message() / format_limit() in backend/signal_bot.py. */
export function previewMessage(s: {
  mode: Mode; side: Side; symbol: string; entry: number; sl: number; tp: number; pair: string;
  description?: string | null;
  limit?: { rr: number; until: number; now: number }; // until = epoch ms
}): string {
  const why = s.description ? `\n${s.description}` : "";
  if (s.limit) {
    const until = new Date(s.limit.until).toLocaleTimeString("en-GB", { timeZone: "Asia/Phnom_Penh", hour: "2-digit", minute: "2-digit" });
    return `${s.side === "BUY" ? "🟢" : "🔴"} ${s.mode === "scalping" ? "SCALP" : "SWING"} ${s.side} LIMIT ${s.symbol} (${s.pair})\n` +
      `Entry (limit): ${py(s.entry)}\nSL:    ${py(s.sl)}\nTP:    ${py(s.tp)}\nRR:    1:${py(s.limit.rr)}\n` +
      `Valid until ${until} (Cambodia)\nNow: ${py(s.limit.now)}${why}`;
  }
  return `${s.side === "BUY" ? "🟢" : "🔴"} ${s.side} ${s.symbol} · ${s.mode === "scalping" ? "SCALP" : "SWING"} (${s.pair})\n` +
    `Entry: ${py(s.entry)}\nSL:    ${py(s.sl)}\nTP:    ${py(s.tp)}${why}`;
}
