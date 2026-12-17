import { botAuth, fail, noStore } from "@/lib/secure";
import { addAudit, endLimit, fillLimit, openManual, placeLimit, rejectManual, setMessageId } from "@/lib/store";

export const dynamic = "force-dynamic";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const epoch = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

/**
 * What the bot reports about a manual signal. Queued: `open` (market), `pending` (limit placed) or `rejected`.
 * Pending limit: `message` (Telegram id for the replies), `filled`, `not_filled` or `cancelled`.
 * Each step succeeds once; only then does the bot post to Telegram. Repeating the identical call is safe.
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
    if (b.status === "not_filled" || b.status === "cancelled") {
      if (typeof b.reason !== "string" || !b.reason) return fail("bad reason");
      const reason = b.reason.slice(0, 200);
      const ok = await endLimit(b.id, b.status, reason);
      if (ok) await addAudit(null, "bot", `manual.${b.status}`, b.id, reason);
      return Response.json({ ok }, { headers: noStore });
    }
    if (b.status === "message") {
      if (!epoch(b.message_id) || !Number.isSafeInteger(b.message_id)) return fail("bad message_id");
      return Response.json({ ok: await setMessageId(b.id, b.message_id) }, { headers: noStore });
    }
    if (!epoch(b.bar_time) || !epoch(b.track_from)) return fail("bad bar_time/track_from");
    if (b.status === "filled") {
      const ok = await fillLimit(b.id, b.track_from, b.bar_time);
      if (ok) await addAudit(null, "bot", "manual.filled", b.id);
      return Response.json({ ok }, { headers: noStore });
    }
    if (!finite(b.rr) || b.rr <= 0) return fail("bad rr");
    if (typeof b.symbol !== "string" || !b.symbol || b.symbol.length > 20) return fail("bad symbol");
    if (b.status === "pending") {
      if (!epoch(b.valid_until) || !epoch(b.valid_broker)) return fail("bad valid_until/valid_broker");
      const ok = await placeLimit({
        id: b.id, symbol: b.symbol, rr: b.rr, bar_time: b.bar_time, track_from: b.track_from,
        valid_until: b.valid_until, valid_broker: b.valid_broker,
      });
      if (ok) await addAudit(null, "bot", "manual.pending", b.id, `RR 1:${b.rr}`);
      return Response.json({ ok }, { headers: noStore });
    }
    if (b.status !== "open") return fail("bad status");
    if (!finite(b.entry) || b.entry <= 0) return fail("bad entry");
    const ok = await openManual({
      id: b.id, symbol: b.symbol, entry: b.entry, rr: b.rr, bar_time: b.bar_time, track_from: b.track_from,
    });
    if (ok) await addAudit(null, "bot", "manual.open", b.id, `entry ${b.entry} · RR 1:${b.rr}`);
    return Response.json({ ok }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
