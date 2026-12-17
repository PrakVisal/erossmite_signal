import { guard } from "@/lib/guard";
import { liveStreamUrl, signManualToken } from "@/lib/live-token";
import { manualId, manualInput } from "@/lib/manual";
import { fail, noStore } from "@/lib/secure";
import { addAudit, getSettings, listManual, manualLeft, queueManual } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The admin's list of manual signals (every status) + what the form needs. Never cached, never for viewers. */
export async function GET() {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  try {
    const [signals, left, s] = await Promise.all([listManual(50), manualLeft(g.uid), getSettings()]);
    const pairs = {
      swing: `${s.swing.entry_tf}/${s.swing.trend_tf}`,
      scalping: `${s.scalping.entry_tf}/${s.scalping.trend_tf}`,
    };
    return Response.json({ signals, left, pairs, telegram: s.telegram_enabled, session_end_utc: s.session_end_utc, ready: !!liveStreamUrl() }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

/**
 * Saves a MARKET or LIMIT signal as `queued` and returns a signed copy of it. The admin's browser hands that to the bot
 * (POST /manual through the tunnel); the bot checks the live price and reports back to /api/bot/manual.
 * Nothing is sent to subscribers by this route. The same key always gives the same signal (double click, retry).
 */
export async function POST(req: Request) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const input = manualInput(await req.json().catch(() => null));
  if (typeof input === "string") return fail(input);
  const base = liveStreamUrl();
  if (!base) return fail("The connection to the bot is not set up (NEXT_PUBLIC_LIVE_URL, LIVE_STREAM_SECRET)", 503);

  try {
    const cfg = (await getSettings())[input.mode];
    const save = (i: number) => queueManual({
      ...input, id: manualId(input.mode, cfg.entry_tf, Date.now() + i * 2000), uid: g.uid,
      entry_tf: cfg.entry_tf, trend_tf: cfg.trend_tf,
    });
    let { row, created } = await save(0);
    // no row = hourly limit, or another signal already has this second's id: then take a later one
    for (let i = 1; !row && i <= 8 && (await manualLeft(g.uid)) > 0; i++) ({ row, created } = await save(i));
    if (!row) return fail("Not sent: the limit for manual signals per hour is reached", 429);
    if (created) {
      await addAudit(g.uid, g.tag, "manual.send", row.id,
        `${input.order_type.toUpperCase()} ${input.side} ${input.mode} · ${input.order_type === "limit" ? `entry ${input.entry} · ` : ""}price ${input.price} · SL ${input.sl} · TP ${input.tp}`);
    }
    return Response.json({ id: row.id, url: `${base}/manual`, token: signManualToken(row) }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
