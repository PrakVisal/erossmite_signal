import type { NextRequest } from "next/server";
import { ownerTelegramId } from "@/lib/db";
import { guard, userTag } from "@/lib/guard";
import { canEditSelfOrManage, denyReason } from "@/lib/permissions";
import { fail, noStore } from "@/lib/secure";
import { addAudit, deleteUserSessions, getUserById, listUserSessions } from "@/lib/store";
import { isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Logged-in devices of one user (any admin can look). */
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

/** Log out one device (?session=<id>) or every device. Your own, a viewer's, or (Owner only) another admin's. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");
  const one = req.nextUrl.searchParams.get("session");
  if (one !== null && !isRowId(one)) return fail("bad session id");
  try {
    const found = await getUserById(id);
    if (!found) return fail("User not found", 404);
    const target = { id: found.id, role: found.role, owner: found.telegram_id === ownerTelegramId() };
    if (!canEditSelfOrManage(g, target)) return fail(denyReason(g, target), 403);
    const removed = await deleteUserSessions(id, one ?? undefined);
    if (removed) await addAudit(g.uid, g.tag, one ? "session.revoke" : "session.revoke_all", userTag(found), `${removed} device(s)`);
    return Response.json({ removed }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
