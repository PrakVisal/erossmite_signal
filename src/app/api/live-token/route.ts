import { guard } from "@/lib/guard";
import { liveStreamUrl, signLiveToken } from "@/lib/live-token";
import { fail, noStore } from "@/lib/secure";

export const dynamic = "force-dynamic";

/**
 * A 5-minute token for the bot's live price stream, only after the full database login check (never cached).
 * The page asks again before it runs out, so a logged-out or deactivated user is cut off within 5 minutes.
 */
export async function POST() {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  const base = liveStreamUrl();
  if (!base) return fail("live stream not set up", 404);
  const { token, expires_in } = signLiveToken(g.uid);
  return Response.json({ url: `${base}/stream?token=${encodeURIComponent(token)}`, expires_in }, { headers: noStore });
}
