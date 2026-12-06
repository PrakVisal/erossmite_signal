import { guard } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { deleteUserSessions, deleteViewer, emailTaken, setUserEmail, setViewerActive } from "@/lib/store";
import type { AppUser } from "@/lib/types";
import { cleanEmail, isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const NOT_VIEWER = "User not found, or it is the admin (the admin is managed by ADMIN_TELEGRAM_ID)";

/**
 * Change a user: { email?: string | null } for anyone (admin included);
 * { active?: boolean, role?: "viewer" } for viewers only. Promotion to admin is refused.
 */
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

  if (body.role !== undefined && body.role !== "viewer") {
    return fail("Admins cannot be created here. The admin is set by ADMIN_TELEGRAM_ID on the server.", 403);
  }
  if (body.active !== undefined && typeof body.active !== "boolean") return fail("active must be true or false");
  const email = body.email === undefined ? undefined : cleanEmail(body.email);
  if (email === false) return fail("email is not a valid email address");

  try {
    let user: AppUser | null = null;
    if (email !== undefined) {
      if (email && (await emailTaken(email, id))) return fail("This email is already used by another user", 409);
      user = await setUserEmail(id, email);
      if (!user) return fail("User not found", 404);
    }
    if (typeof body.active === "boolean") {
      user = await setViewerActive(id, body.active);
      if (!user) return fail(NOT_VIEWER, 404);
      if (!body.active) await deleteUserSessions(id); // logged out on every device, not just blocked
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
    if (!(await deleteViewer(id))) return fail(NOT_VIEWER, 404);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
