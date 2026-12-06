import type { NextRequest } from "next/server";
import { guard } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { listAudit } from "@/lib/store";
import { isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Activity log, newest first. ?before=<id> for the next page. Admin only. */
export async function GET(req: NextRequest) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const p = req.nextUrl.searchParams;
  const before = p.get("before");
  if (before !== null && !isRowId(before)) return fail("bad cursor");
  const limit = Math.min(200, Math.max(1, Number(p.get("limit")) || 50));
  try {
    const entries = await listAudit(limit, before ?? undefined);
    return Response.json({ entries, more: entries.length === limit }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
