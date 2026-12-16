// Rules for signals an admin sends by hand. Pure module: the form, the API route and the tests share it.
// The bot checks everything again against its own live price: keep in sync with MANUAL_* in backend/signal_bot.py.
import type { Mode } from "./types";

export type Side = "BUY" | "SELL";

export const MANUAL = {
  perHour: 5, // signals per admin per hour (refused and timed-out ones do not count)
  queueSec: 180, // not picked up by the bot within this time: expired, never sent
  maxMove: 1.0, // the bot refuses when the price moved more than this since Send
  minRR: 0.5,
  maxRR: 10,
  noteMax: 300,
} as const;

export interface ManualInput {
  mode: Mode;
  side: Side;
  price: number; // the live price the admin saw at Send (ask for BUY, bid for SELL)
  sl: number;
  tp: number;
  note: string | null;
  key: string; // idempotency key: one per confirmed send
}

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

const price = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1_000_000;

/** Validates the request body field by field. Error text or clean data. */
export function manualInput(v: unknown): ManualInput | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return "invalid JSON body";
  const b = v as Record<string, unknown>;
  if (b.mode !== "swing" && b.mode !== "scalping") return "bad mode";
  if (b.side !== "BUY" && b.side !== "SELL") return "bad side";
  if (!price(b.price) || !price(b.sl) || !price(b.tp)) return "price, sl and tp must be positive numbers";
  if (typeof b.key !== "string" || !/^[A-Za-z0-9-]{16,64}$/.test(b.key)) return "bad key";
  if (b.note !== undefined && b.note !== null && (typeof b.note !== "string" || b.note.length > MANUAL.noteMax)) {
    return `note must be text of at most ${MANUAL.noteMax} characters`;
  }
  const input: ManualInput = {
    mode: b.mode, side: b.side, price: round2(b.price), sl: round2(b.sl), tp: round2(b.tp),
    note: typeof b.note === "string" ? b.note.trim() || null : null, key: b.key,
  };
  const levels = checkLevels(input.side, input.price, input.sl, input.tp);
  return "error" in levels ? levels.error : input;
}

/** Same form as the bot's ids. Never on a full minute: the bot's own ids always are, so the two cannot collide. */
export function manualId(mode: Mode, tf: string, now = Date.now()): string {
  const s = Math.floor(now / 1000);
  return `${mode}-XAUUSD-${tf}-${s % 60 === 0 ? s + 1 : s}`;
}

/** A number as Python prints it (2650 -> "2650.0"), so the preview equals the real message. */
const py = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** The Telegram message subscribers get. Keep in sync with format_message() in backend/signal_bot.py. */
export function previewMessage(s: {
  mode: Mode; side: Side; symbol: string; entry: number; sl: number; tp: number; pair: string;
}): string {
  return `${s.side === "BUY" ? "🟢" : "🔴"} ${s.side} ${s.symbol} · ${s.mode === "scalping" ? "SCALP" : "SWING"} (${s.pair})\n` +
    `Entry: ${py(s.entry)}\nSL:    ${py(s.sl)}\nTP:    ${py(s.tp)}`;
}
