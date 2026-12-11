import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, SESSION_LIMITS, createSession } from "@/lib/auth";
import { deviceLabel } from "@/lib/format";
import { clientIp, fail, randomToken, rateLimit } from "@/lib/secure";
import { addAudit, getUserByTelegramId, insertSession, pollLoginRequest } from "@/lib/store";
import { userTag } from "@/lib/guard";
import { LOGIN_COOKIE, sha256 } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const polls = new Map<string, { n: number; reset: number }>();

/** Step 3: the login page asks every ~2 s whether the request was confirmed in Telegram. */
export async function POST(req: Request) {
  const wait = rateLimit(polls, clientIp(req), 400, 10 * 60 * 1000);
  if (wait > 0) return Response.json({ status: "wait" }, { status: 429, headers: { "Retry-After": String(wait) } });

  const secret = (await cookies()).get(LOGIN_COOKIE)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(secret)) return Response.json({ status: "expired" }, { headers: { "Cache-Control": "no-store" } });

  try {
    const r = await pollLoginRequest(sha256(secret));
    if (r.status !== "approved" || !r.telegram_id) {
      return Response.json({ status: r.status }, { headers: { "Cache-Control": "no-store" } });
    }
    const user = await getUserByTelegramId(r.telegram_id);
    if (!user || !user.active) return Response.json({ status: "rejected" }, { headers: { "Cache-Control": "no-store" } });

    // New server-side session: random key in the (signed) cookie, only its hash in the database.
    const sid = randomToken();
    const { max } = SESSION_LIMITS[user.role];
    const device = deviceLabel(req.headers.get("user-agent"));
    await insertSession(user.id, sha256(sid), device, max);
    await addAudit(user.id, userTag(user), "login", null, `${device} · as ${user.role}`);

    const res = NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(COOKIE, await createSession({ uid: user.id, role: user.role, sid }), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: max, // the browser keeps it for the whole session; the token inside is renewed every few minutes
    });
    res.cookies.set(LOGIN_COOKIE, "", { httpOnly: true, path: "/api/login", maxAge: 0 });
    return res;
  } catch {
    return fail("server error", 500);
  }
}
