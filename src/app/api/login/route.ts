import { NextResponse } from "next/server";
import { COOKIE, SESSION_MAX_AGE, createSession } from "@/lib/auth";
import { clientIp, fail, rateLimit } from "@/lib/secure";
import { getUserByTelegramId, touchLogin } from "@/lib/store";
import { verifyTelegramLogin } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const attempts = new Map<string, { n: number; reset: number }>();
const MAX_ATTEMPTS = 10; // per IP per window
const WINDOW_MS = 10 * 60 * 1000;
const MAX_BODY = 4096;

const slow = () => new Promise((r) => setTimeout(r, 700)); // slow down guessing

/** Telegram Login Widget callback data -> session cookie. Only ids in the users table, and active, get in. */
export async function POST(req: Request) {
  const wait = rateLimit(attempts, clientIp(req), MAX_ATTEMPTS, WINDOW_MS);
  if (wait > 0) {
    return Response.json({ error: "Too many login attempts, try again later" },
      { status: 429, headers: { "Retry-After": String(wait), "Cache-Control": "no-store" } });
  }

  const token = process.env.TELEGRAM_LOGIN_BOT_TOKEN;
  if (!token || !process.env.AUTH_SECRET) {
    return fail("Server not configured: set TELEGRAM_LOGIN_BOT_TOKEN and AUTH_SECRET.", 500);
  }

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return fail("invalid login data");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("invalid login data");
  }

  const v = verifyTelegramLogin(body, token);
  if (!v.ok) {
    await slow();
    return fail(v.error, 401);
  }

  try {
    const user = await getUserByTelegramId(v.user.telegram_id);
    if (!user || !user.active) {
      await slow();
      return fail("This Telegram account is not allowed. Ask the admin to add your Telegram ID.", 403);
    }
    await touchLogin(user.id, v.user.username, v.user.first_name);

    const res = NextResponse.json({ ok: true, role: user.role }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(COOKIE, await createSession({ uid: user.id, role: user.role }), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
    return res;
  } catch {
    return fail("server error", 500);
  }
}
