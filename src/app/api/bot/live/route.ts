import { botAuth, fail, noStore } from "@/lib/secure";
import { saveLive } from "@/lib/store";
import { liveInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Older bots only (about once a second). Current bots send the live price inside /api/bot/sync every ~30 s. */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const live = liveInput(await req.json().catch(() => null));
  if (typeof live === "string") return fail(live);
  try {
    await saveLive(live.bid, live.ask, live.time, live.bars);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
