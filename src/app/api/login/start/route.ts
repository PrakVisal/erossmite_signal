import { NextResponse } from "next/server";
import { clientIp, fail, rateLimit } from "@/lib/secure";
import { createLoginRequest } from "@/lib/store";
import { LOGIN_COOKIE, LOGIN_TTL_SEC, loginBotName, randomCode, randomToken, sha256 } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const starts = new Map<string, { n: number; reset: number }>();

/**
 * Step 1 of the Telegram login: create a one-time request. The link token goes to Telegram (t.me/<bot>?start=...);
 * the browser keeps a separate secret in an httpOnly cookie, so only this browser can collect the session.
 */
export async function POST(req: Request) {
  const wait = rateLimit(starts, clientIp(req), 10, 10 * 60 * 1000);
  if (wait > 0) {
    return Response.json({ error: "Too many login attempts, try again later" },
      { status: 429, headers: { "Retry-After": String(wait), "Cache-Control": "no-store" } });
  }
  const bot = loginBotName();
  if (!bot || !process.env.TELEGRAM_LOGIN_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET || !process.env.AUTH_SECRET) {
    return fail("Login is not configured on the server.", 500);
  }

  const token = randomToken();
  const secret = randomToken();
  const code = randomCode();
  try {
    await createLoginRequest(sha256(token), sha256(secret), code, LOGIN_TTL_SEC);
  } catch {
    return fail("server error", 500);
  }

  const res = NextResponse.json(
    { url: `https://t.me/${bot}?start=${token}`, code, expires_in: LOGIN_TTL_SEC },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(LOGIN_COOKIE, secret, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/login",
    maxAge: LOGIN_TTL_SEC,
  });
  return res;
}
