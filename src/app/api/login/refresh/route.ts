import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ACCESS_TTL, COOKIE, SESSION_LIMITS, createSession, verifyExpiredSession } from "@/lib/auth";
import { checkSession } from "@/lib/guard";
import { fail } from "@/lib/secure";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

const cookieOpts = (role: Role) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_LIMITS[role].max,
});

/**
 * Renews the 10-minute login token while the session in the database is still valid (not logged out, revoked,
 * expired or idle too long; user active). The role comes from the database, so a promotion / demotion applies here.
 * Null = the session is over. Throws on database errors.
 */
async function renew(): Promise<{ token: string; role: Role } | null> {
  const s = await verifyExpiredSession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const user = await checkSession(s);
  if (!user) return null;
  return { token: await createSession({ uid: s.uid, role: user.role, sid: s.sid }), role: user.role };
}

/** From the page, every few minutes while someone is using it. */
export async function POST() {
  let r: Awaited<ReturnType<typeof renew>>;
  try {
    r = await renew();
  } catch {
    return fail("server error", 500); // keep the cookie: try again later
  }
  if (!r) {
    const res = NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
    res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
    return res;
  }
  const res = NextResponse.json({ ok: true, expires_in: ACCESS_TTL }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set(COOKIE, r.token, cookieOpts(r.role));
  return res;
}

/** From the middleware (a page opened with an expired token): renew and go back, else to the login page. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = url.searchParams.get("next") ?? "/";
  // same-site paths only: "/history" yes, "//evil.com" or "/\evil.com" no
  const back = /^\/(?![\/\\])[^\s]*$/.test(next) ? new URL(next, url.origin) : new URL("/", url.origin);
  if (back.origin !== url.origin || back.pathname.startsWith("/api/")) back.href = new URL("/", url.origin).href;
  let r: Awaited<ReturnType<typeof renew>> = null;
  try {
    r = await renew();
  } catch {
    r = null;
  }
  const res = NextResponse.redirect(r ? back : new URL("/login", url.origin), { headers: { "Cache-Control": "no-store" } });
  if (r) res.cookies.set(COOKIE, r.token, cookieOpts(r.role));
  else res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
