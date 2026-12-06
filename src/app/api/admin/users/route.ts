import { isTelegramId, ownerTelegramId } from "@/lib/db";
import { guard, userTag } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { addAudit, addViewer, emailTaken, listUsers } from "@/lib/store";
import { cleanEmail } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  try {
    const owner = ownerTelegramId();
    const users = (await listUsers()).map((u) => ({ ...u, owner: u.telegram_id === owner }));
    return Response.json({ users, me: { id: g.uid, owner: g.owner } }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

/** Add a viewer by numeric Telegram id (+ optional email). Admins are made by the Owner (PATCH role). */
export async function POST(req: Request) {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("invalid JSON body");

  const rawId = typeof body.telegram_id === "number" ? String(body.telegram_id) : body.telegram_id;
  if (typeof rawId !== "string" || !isTelegramId(rawId.trim())) {
    return fail("telegram_id must be a positive whole number (the numeric Telegram user id)");
  }
  if (body.role !== undefined && body.role !== "viewer") {
    return fail("New users start as viewer. The Owner can make them admin afterwards.", 403);
  }
  const email = cleanEmail(body.email);
  if (email === false) return fail("email is not a valid email address");

  try {
    if (email && (await emailTaken(email))) return fail("This email is already used by another user", 409);
    const user = await addViewer(rawId.trim(), email);
    if (!user) return fail("This Telegram id is already in the list", 409);
    await addAudit(g.uid, g.tag, "user.add", userTag(user), "as viewer");
    return Response.json({ user }, { status: 201, headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
