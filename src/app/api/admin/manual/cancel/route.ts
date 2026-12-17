import { guard } from "@/lib/guard";
import { liveStreamUrl, signCancelToken } from "@/lib/live-token";
import { fail, noStore } from "@/lib/secure";
import { addAudit, cancelQueued } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Cancels a manual signal (any admin). Still queued: done here. A pending limit: returns a signed request the
 * admin's browser hands to the bot, which first checks that the entry was not touched a moment ago.
 */
export async function POST(req: Request) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const b = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof b?.id !== "string" || b.id.length === 0 || b.id.length > 100) return fail("bad id");

  try {
    const { cancelled, status } = await cancelQueued(b.id);
    if (status === null) return fail("No such signal", 404);
    if (cancelled) {
      await addAudit(g.uid, g.tag, "manual.cancelled", b.id, "before it was sent");
      return Response.json({ cancelled: true }, { headers: noStore });
    }
    if (status !== "pending") return fail("Too late to cancel: it is no longer waiting", 409);
    const base = liveStreamUrl();
    if (!base) return fail("The connection to the bot is not set up", 503);
    await addAudit(g.uid, g.tag, "manual.cancel", b.id);
    return Response.json({ cancelled: false, url: `${base}/manual`, token: signCancelToken(b.id) }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
