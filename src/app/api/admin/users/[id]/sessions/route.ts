import type { NextRequest } from "next/server";
import { guard } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { deleteUserSessions, listUserSessions } from "@/lib/store";
import { isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Logged-in devices of one user (admin only; works for the admin row too). */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");
  try {
    return Response.json({ sessions: await listUserSessions(id) }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

/** Log out one device (?session=<id>) or, without it, every device of the user. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");
  const one = req.nextUrl.searchParams.get("session");
  if (one !== null && !isRowId(one)) return fail("bad session id");
  try {
    const removed = await deleteUserSessions(id, one ?? undefined);
    return Response.json({ removed }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
