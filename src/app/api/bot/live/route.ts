import { TFS } from "@/lib/settings";
import { botAuth, fail, noStore } from "@/lib/secure";
import { saveLive } from "@/lib/store";
import type { Candle } from "@/lib/types";

export const dynamic = "force-dynamic";

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isPrice = (x: unknown): x is number | null => x === null || (isNum(x) && x > 0);

/** Bot -> live bid/ask + forming candle per timeframe (about once a second). */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { bid?: unknown; ask?: unknown; time?: unknown; bars?: unknown } | null;
  if (!b) return fail("bad body");
  const bid = b.bid ?? null;
  const ask = b.ask ?? null;
  if (!isPrice(bid) || !isPrice(ask)) return fail("bid/ask must be positive numbers or null");
  const time = b.time ?? null;
  if (time !== null && !(Number.isInteger(time) && (time as number) > 0)) return fail("time must be a positive integer or null");

  if (!b.bars || typeof b.bars !== "object" || Array.isArray(b.bars)) return fail("bars must be an object");
  const entries = Object.entries(b.bars as Record<string, unknown>);
  if (entries.length > TFS.length) return fail("too many timeframes");
  const bars: Record<string, Candle> = {};
  for (const [tf, c] of entries) {
    if (!(TFS as readonly string[]).includes(tf)) return fail("bad timeframe");
    if (!Array.isArray(c) || c.length !== 5 || !c.every(isNum)) return fail("each bar must be [time, open, high, low, close]");
    bars[tf] = c as Candle;
  }

  try {
    await saveLive(bid, ask, time as number | null, bars);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
