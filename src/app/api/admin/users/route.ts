import { isTelegramId } from "@/lib/db";
import { guard } from "@/lib/guard";
import { fail, noStore } from "@/lib/secure";
import { addViewer, emailTaken, listUsers } from "@/lib/store";
import { cleanEmail } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard("admin");
  if (g instanceof Response) return g;
  try {
    return Response.json({ users: await listUsers() }, { headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}

/** Add a viewer by numeric Telegram id (+ optional email). Admins come only from ADMIN_TELEGRAM_ID. */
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
    return fail("Only viewers can be added here. The admin is set by ADMIN_TELEGRAM_ID on the server.", 403);
  }
  const email = cleanEmail(body.email);
  if (email === false) return fail("email is not a valid email address");

  try {
    if (email && (await emailTaken(email))) return fail("This email is already used by another user", 409);
    const user = await addViewer(rawId.trim(), email);
    if (!user) return fail("This Telegram id is already in the list", 409);
    return Response.json({ user }, { status: 201, headers: noStore });
  } catch {
    return fail("database error", 500);
  }
}
