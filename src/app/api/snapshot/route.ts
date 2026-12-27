import type { NextRequest } from "next/server";
import { fail, sharedCache } from "@/lib/secure";
import { getContext, getHeartbeat, getLive, getStats, getZones } from "@/lib/store";
import type { Mode } from "@/lib/types";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

/**
 * Everything the dashboard refreshes often, in ONE call (Vercel bills per call): bot status, live price with the
 * newest candles, OB / FVG zones, the market context cards and the stats of the mode in view. The signal list and chart history have their
 * own, rarer calls; the dashboard refetches the list when these stats change (new signal or a close).
 */
export async function GET(req: NextRequest) {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  const mode = req.nextUrl.searchParams.get("mode");
  if (mode && mode !== "swing" && mode !== "scalping") return fail("bad mode");
  try {
    const [status, live, zones, stats, context] = await Promise.all([
      getHeartbeat(),
      getLive(),
      getZones(),
      getStats((mode as Mode) || undefined),
      getContext(),
    ]);
    return Response.json({ status, live, zones, stats, context }, { headers: sharedCache });
  } catch {
    return fail("database error", 500);
  }
}
