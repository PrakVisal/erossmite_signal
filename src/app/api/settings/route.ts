import { sanitize } from "@/lib/settings";
import { fail, noStore } from "@/lib/secure";
import { addAudit, getSettings, saveSettings } from "@/lib/store";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  try {
    return Response.json(await getSettings(), { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

/** "swing.rr: 2 → 2.5" for every value that changed (for the activity log). */
function diff(before: unknown, after: unknown, path = ""): string[] {
  if (before && after && typeof before === "object" && typeof after === "object") {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap((k) =>
      diff((before as Record<string, unknown>)[k], (after as Record<string, unknown>)[k], path ? `${path}.${k}` : k));
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [`${path}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`];
}

export async function PUT(req: Request) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("invalid JSON body");
  try {
    const before = await getSettings();
    const clean = sanitize(body); // clamps every value to a safe range
    await saveSettings(clean);
    const changes = diff(before, clean);
    if (changes.length) await addAudit(g.uid, g.tag, "settings.update", null, changes.join("\n"));
    return Response.json(clean, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
