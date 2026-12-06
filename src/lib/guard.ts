// Node-only (route handlers, server components). Do not import from middleware.
import { cookies } from "next/headers";
import { COOKIE, SESSION_LIMITS, verifySession, type Session } from "./auth";
import { ownerTelegramId } from "./db";
import { fail, sha256 } from "./secure";
import { getSessionAccess, touchSession } from "./store";
import type { Role } from "./types";

export interface CurrentUser {
  uid: string;
  role: Role; // from the database, not from the cookie
  owner: boolean; // ADMIN_TELEGRAM_ID: the only one who can promote / demote admins
  tag: string; // "email (telegram id)" etc., for the activity log
  sessionHash: string; // sha256 of the cookie's session key = sessions.token_hash
}

/** How a user is named in the activity log: email, else @username, plus the Telegram ID. */
export function userTag(u: { telegram_id: string; email: string | null; username: string | null }): string {
  const name = u.email ?? (u.username ? `@${u.username}` : null);
  return name ? `${name} (${u.telegram_id})` : u.telegram_id;
}

const idleLimits: Record<Role, number> = { admin: SESSION_LIMITS.admin.idle, viewer: SESSION_LIMITS.viewer.idle };

/** Checks a session against the database (exists, not expired or idle too long, user active). */
export async function checkSession(s: Pick<Session, "uid" | "sid">): Promise<CurrentUser | null> {
  const sessionHash = sha256(s.sid);
  const row = await getSessionAccess(sessionHash, s.uid, idleLimits);
  if (!row) return null;
  if (row.stale) await touchSession(row.id).catch(() => undefined); // sliding idle timeout
  return { uid: s.uid, role: row.role, owner: row.telegram_id === ownerTelegramId(), tag: userTag(row), sessionHash };
}

/**
 * The cookie proves which session this is; the database decides whether it is still valid *now*.
 * Null when there is no valid cookie, the session was logged out / revoked / expired, or the user is inactive.
 */
export async function currentUser(): Promise<CurrentUser | null> {
  const s = await verifySession((await cookies()).get(COOKIE)?.value);
  return s ? checkSession(s) : null;
}

/**
 * Use first in every user-facing route handler:
 *   const g = await guard("viewer"); if (g instanceof Response) return g;
 */
export async function guard(need: Role): Promise<CurrentUser | Response> {
  let user: CurrentUser | null;
  try {
    user = await currentUser();
  } catch {
    return fail("server error", 500);
  }
  if (!user) return fail("unauthorized", 401);
  if (need === "admin" && user.role !== "admin") return fail("forbidden", 403);
  return user;
}
