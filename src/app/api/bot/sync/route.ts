import { botAuth, fail, noStore } from "@/lib/secure";
import { contextInput } from "@/lib/context";
import { getSettings, listOpenSignals, listPendingLimits, saveCandles, saveContext, saveHeartbeat, saveLive, saveZones } from "@/lib/store";
import { candlesByTf, chartZones, liveInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The bot's ONE call per cycle (~30 s in session, 600 s outside): heartbeat, and optionally the live price with the
 * newest candles (`live`), chart history of timeframes with a newly closed candle (`candles`) and the OB / FVG zones
 * (`zones`, display only) and the market context cards (`context`: prices every call, the 24 h lines only after a new
 * M15 candle; display only). Answers with settings, open signals to track and pending limits to watch. Older bots send only the heartbeat part.
 */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Array.isArray(b)) return fail("bad body");

  // validate everything before writing anything
  const live = b.live === undefined ? null : liveInput(b.live);
  if (typeof live === "string") return fail(live);
  const candles = b.candles === undefined ? null : candlesByTf(b.candles, 1000);
  if (b.candles !== undefined && !candles) return fail("bad candles");
  const zones = b.zones === undefined ? null : chartZones(b.zones);
  if (b.zones !== undefined && !zones) return fail("bad zones");
  const context = b.context === undefined ? null : contextInput(b.context);
  if (typeof context === "string") return fail(context);

  try {
    await Promise.all([
      saveHeartbeat({
        bid: n(b.bid),
        ask: n(b.ask),
        spread: n(b.spread),
        in_session: b.in_session !== false,
        interval: n(b.interval) ?? 30,
      }),
      live ? saveLive(live.bid, live.ask, live.time, live.bars) : null,
      ...Object.entries(candles ?? {}).map(([tf, c]) => saveCandles(tf, c)),
      zones ? saveZones(zones) : null,
      context ? saveContext(context.items, context.lines) : null,
    ]);
    const [settings, open, pending_signals] = await Promise.all([getSettings(), listOpenSignals(), listPendingLimits()]);
    const open_signals = open.map((s) => ({
      id: s.id, mode: s.mode, side: s.side, entry: s.entry, sl: s.sl, tp: s.tp,
      rr: s.rr, entry_tf: s.entry_tf, bar_time: s.bar_time, track_from: s.track_from,
      order_type: s.order_type,
    }));
    return Response.json({ settings, open_signals, pending_signals }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
