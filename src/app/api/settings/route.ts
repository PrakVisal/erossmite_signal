import { sanitize } from "@/lib/settings";
import { fail, noStore } from "@/lib/secure";
import { getSettings, saveSettings } from "@/lib/store";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  try {
    return Response.json(await getSettings(), { headers: noStore });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "database error", 500);
  }
}

export async function PUT(req: Request) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("invalid JSON body");
  try {
    const clean = sanitize(body); // clamps every value to a safe range
    await saveSettings(clean);
    return Response.json(clean, { headers: noStore });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "database error", 500);
  }
}
