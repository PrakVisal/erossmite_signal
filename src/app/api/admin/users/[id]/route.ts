import { guard } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { deleteUserSessions, deleteViewer, updateViewer } from "@/lib/store";
import { cleanLabel, isRowId } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const NOT_VIEWER = "User not found, or it is the admin (the admin is managed by ADMIN_TELEGRAM_ID)";

/** Change a viewer: { active?: boolean, label?: string | null, role?: "viewer" }. Promotion to admin is refused. */
export async function PATCH(req: Request, ctx: Ctx) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!isRowId(id)) return fail("bad id");

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("invalid JSON body");
  const allowed = new Set(["active", "label", "role"]);
  if (Object.keys(body).some((k) => !allowed.has(k))) return fail("unknown field");

  if (body.role !== undefined && body.role !== "viewer") {
    return fail("Admins cannot be created here. The admin is set by ADMIN_TELEGRAM_ID on the server.", 403);
  }
  if (body.active !== undefined && typeof body.active !== "boolean") return fail("active must be true or false");
  const patch: { active?: boolean; label?: string | null } = {};
  if (typeof body.active === "boolean") patch.active = body.active;
  if (body.label !== undefined) {
    const label = cleanLabel(body.label);
    if (label === false) return fail("label must be text, at most 60 characters");
    patch.label = label;
  }

  try {
    const user = await updateViewer(id, patch);
    if (!user) return fail(NOT_VIEWER, 404);
    if (patch.active === false) await deleteUserSessions(id); // logged out on every device, not just blocked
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
