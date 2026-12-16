import { botAuth, fail, noStore } from "@/lib/secure";
import { addAudit, openManual, rejectManual } from "@/lib/store";

export const dynamic = "force-dynamic";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const epoch = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

/**
 * The bot's answer for a queued manual signal: `open` (checked, live price as entry) or `rejected` + reason.
 * `open` succeeds once; only then does the bot post to Telegram. Repeating the identical call is safe.
 */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || Array.isArray(b)) return fail("bad body");
  if (typeof b.id !== "string" || b.id.length === 0 || b.id.length > 100) return fail("bad id");

  try {
    if (b.status === "rejected") {
      if (typeof b.reason !== "string" || !b.reason) return fail("bad reason");
      const reason = b.reason.slice(0, 200);
      const ok = await rejectManual(b.id, reason);
      if (ok) await addAudit(null, "bot", "manual.rejected", b.id, reason);
      return Response.json({ ok }, { headers: noStore });
    }
    if (b.status !== "open") return fail("bad status");
    if (!finite(b.entry) || b.entry <= 0 || !finite(b.rr) || b.rr <= 0) return fail("bad entry/rr");
    if (!epoch(b.bar_time) || !epoch(b.track_from)) return fail("bad bar_time/track_from");
    if (typeof b.symbol !== "string" || !b.symbol || b.symbol.length > 20) return fail("bad symbol");
    const ok = await openManual({
      id: b.id, symbol: b.symbol, entry: b.entry, rr: b.rr, bar_time: b.bar_time, track_from: b.track_from,
    });
    if (ok) await addAudit(null, "bot", "manual.open", b.id, `entry ${b.entry} · RR 1:${b.rr}`);
    return Response.json({ ok }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
