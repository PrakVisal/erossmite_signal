import { botAuth, fail, noStore } from "@/lib/secure";
import { saveZones } from "@/lib/store";
import type { ChartZone, ChartZones } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_PER_MODE = 20;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** [kind, dir, low, high, born] with kind OB/FVG, dir ±1, low <= high. */
function zoneList(v: unknown): ChartZone[] | null {
  if (!Array.isArray(v) || v.length > MAX_PER_MODE) return null;
  const out: ChartZone[] = [];
  for (const z of v) {
    if (!Array.isArray(z) || z.length !== 5) return null;
    const [kind, dir, lo, hi, born] = z as unknown[];
    if (kind !== "OB" && kind !== "FVG") return null;
    if (dir !== 1 && dir !== -1) return null;
    if (!finite(lo) || !finite(hi) || lo > hi || !finite(born) || born <= 0) return null;
    out.push([kind, dir, lo, hi, Math.round(born)]);
  }
  return out;
}

/** Bot -> website: active OB / FVG zones for the chart (display only). */
export async function POST(req: Request) {
  const denied = botAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { zones?: unknown } | null;
  if (!b || !b.zones || typeof b.zones !== "object") return fail("bad zones");
  const z = b.zones as Record<string, unknown>;
  const swing = zoneList(z.swing ?? []);
  const scalping = zoneList(z.scalping ?? []);
  if (!swing || !scalping) return fail("bad zones");

  try {
    const zones: ChartZones = { swing, scalping };
    await saveZones(zones);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "database error", 500);
  }
}
