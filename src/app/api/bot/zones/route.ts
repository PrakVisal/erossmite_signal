import { botAuth, fail, noStore } from "@/lib/secure";
import { saveZones } from "@/lib/store";
import { chartZones } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Older bots only. Current bots send the zones inside /api/bot/sync when they change (display only). */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { zones?: unknown } | null;
  const zones = chartZones(b?.zones);
  if (!zones) return fail("bad zones");
  try {
    await saveZones(zones);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
