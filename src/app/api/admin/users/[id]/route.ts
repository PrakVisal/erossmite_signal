import { ownerTelegramId } from "@/lib/db";
import { guard, userTag } from "@/lib/guard";
import { canChangeRole, canEditSelfOrManage, canManage, denyReason, DENIED_ADMIN } from "@/lib/permissions";
import { fail, noStore } from "@/lib/secure";
import { sendText } from "@/lib/telegram";
import {
  addAudit, deleteUser, deleteUserSessions, emailTaken, getUserById, setUserActive, setUserEmail, setUserRole,
} from "@/lib/store";
import type { AppUser, Role } from "@/lib/types";
import { cleanEmail, isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** { email?: string | null, active?: boolean, role?: "admin" | "viewer" } — see lib/permissions.ts for who may do what. */
export async function PATCH(req: Request, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("invalid JSON body");
  const allowed = new Set(["active", "email", "role"]);
  const keys = Object.keys(body);
  if (!keys.length || keys.some((k) => !allowed.has(k))) return fail("unknown field");

  if (body.active !== undefined && typeof body.active !== "boolean") return fail("active must be true or false");
  if (body.role !== undefined && body.role !== "admin" && body.role !== "viewer") return fail("role must be admin or viewer");
  const email = body.email === undefined ? undefined : cleanEmail(body.email);
  if (email === false) return fail("email is not a valid email address");

  try {
    const ownerTg = ownerTelegramId();
    const found = await getUserById(id);
    if (!found) return fail("User not found", 404);
    const target = { id: found.id, role: found.role, owner: found.telegram_id === ownerTg };
    const tag = userTag(found);
    let user: AppUser = found;

    // check every requested change before applying any
    if (email !== undefined && !canEditSelfOrManage(g, target)) return fail(denyReason(g, target), 403);
    if (typeof body.active === "boolean" && !canManage(g, target)) return fail(denyReason(g, target), 403);
    if (body.role !== undefined && !canChangeRole(g, target)) {
      return fail(target.owner || target.id === g.uid ? denyReason(g, target) : DENIED_ADMIN, 403);
    }

    if (email !== undefined && email !== found.email) {
      if (email && (await emailTaken(email, id))) return fail("This email is already used by another user", 409);
      user = (await setUserEmail(id, email)) ?? user;
      await addAudit(g.uid, g.tag, "user.email", tag, `${found.email ?? "none"} → ${email ?? "none"}`);
    }
    if (typeof body.active === "boolean" && body.active !== found.active) {
      user = (await setUserActive(id, body.active, ownerTg)) ?? user;
      if (!body.active) await deleteUserSessions(id); // logged out on every device, not just blocked
      await addAudit(g.uid, g.tag, body.active ? "user.activate" : "user.deactivate", tag);
      if (body.active && found.signup) {
        await sendText(Number(found.telegram_id),
          `✅ Your access to ErosSmite Signals is approved.\n\nOpen the website and click "Log in with Telegram".`);
      }
    }
    const role = body.role as Role | undefined;
    if (role && role !== found.role) {
      user = (await setUserRole(id, role, ownerTg)) ?? user;
      await deleteUserSessions(id); // log in again, so every device gets the new permissions at once
      await addAudit(g.uid, g.tag, "user.role", tag, `${found.role} → ${role}`);
    }
    return Response.json({ user }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");
  try {
    const ownerTg = ownerTelegramId();
    const found = await getUserById(id);
    if (!found) return fail("User not found", 404);
    const target = { id: found.id, role: found.role, owner: found.telegram_id === ownerTg };
    if (!canManage(g, target)) return fail(denyReason(g, target), 403);
    if (!(await deleteUser(id, ownerTg))) return fail("User not found", 404);
    await addAudit(g.uid, g.tag, "user.delete", userTag(found), `was ${found.role}`);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
