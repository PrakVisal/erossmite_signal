import { TFS } from "@/lib/settings";
import { botAuth, fail, noStore } from "@/lib/secure";
import { saveCandles } from "@/lib/store";
import { candleList } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Older bots only. Current bots send chart history inside /api/bot/sync, only when a candle closed. */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { tf?: unknown; candles?: unknown } | null;
  if (!b || typeof b.tf !== "string" || !(TFS as readonly string[]).includes(b.tf)) return fail("bad timeframe");
  const candles = candleList(b.candles, 1000);
  if (!candles) return fail("candles must be 1-1000 items of [time, open, high, low, close]");
  try {
    await saveCandles(b.tf, candles);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
