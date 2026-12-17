import type { NextRequest } from "next/server";
import { fail, sharedCache } from "@/lib/secure";
import { countSignals, listSignals } from "@/lib/store";
import type { Mode, SignalStatus } from "@/lib/types";
import { guard } from "@/lib/guard";

export const dynamic = "force-dynamic";

const MODES = ["swing", "scalping"];
const STATUSES = ["pending", "open", "tp", "sl", "expired"];

export async function GET(req: NextRequest) {
  const g = await guard("viewer");
  if (g instanceof Response) return g;
  const p = req.nextUrl.searchParams;
  const mode = p.get("mode");
  const status = p.get("status");
  if (mode && !MODES.includes(mode)) return fail("bad mode");
  if (status && !STATUSES.includes(status)) return fail("bad status");
  const limit = Math.min(500, Math.max(1, Number(p.get("limit")) || 50));
  // `offset` is optional: with it the answer is one page plus `total` (the pager needs it)
  const rawOffset = p.get("offset");
  const offset = rawOffset === null ? null : Number(rawOffset);
  if (offset !== null && (!Number.isInteger(offset) || offset < 0 || offset > 1_000_000)) return fail("bad offset");
  const filter = { mode: (mode as Mode) || undefined, status: (status as SignalStatus) || undefined };
  try {
    if (offset === null) {
      const signals = await listSignals({ ...filter, limit });
      return Response.json({ signals }, { headers: sharedCache });
    }
    const [signals, total] = await Promise.all([listSignals({ ...filter, limit, offset }), countSignals(filter)]);
    return Response.json({ signals, total }, { headers: sharedCache });
  } catch {
    return fail("database error", 500);
  }
}
