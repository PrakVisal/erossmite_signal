import { NextRequest, NextResponse } from "next/server";
import { COOKIE, verifyExpiredSession, verifySession } from "@/lib/auth";

// /api/bot/* is protected by the bot's bearer token inside the route handlers instead.
// /api/telegram/webhook is protected by Telegram's secret_token header (TELEGRAM_WEBHOOK_SECRET) in its handler.
const PUBLIC = ["/login", "/api/login", "/api/bot", "/api/telegram/webhook"];
// Admin only. Viewers may read signals, stats, candles, snapshot and status.
const ADMIN = ["/settings", "/admin", "/api/settings", "/api/admin"];

const under = (pathname: string, list: string[]) => list.some((p) => pathname === p || pathname.startsWith(p + "/"));

/**
 * Edge check of the signed cookie only (fast, no database). Route handlers and the (app) layout re-check the
 * user's role and `active` flag in the database on every request, so a ban or demotion takes effect at once.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (under(pathname, PUBLIC)) return NextResponse.next();

  const token = req.cookies.get(COOKIE)?.value;
  const session = await verifySession(token);
  const api = pathname.startsWith("/api/");

  if (!session) {
    // API: the page renews its token (POST /api/login/refresh) and retries.
    if (api) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    // A page opened with an expired (but genuine) token: renew it and come back; the database decides there.
    if (await verifyExpiredSession(token)) {
      url.pathname = "/api/login/refresh";
      url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
      return NextResponse.redirect(url);
    }
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (session.role !== "admin" && under(pathname, ADMIN)) {
    if (api) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/).*)"] };
