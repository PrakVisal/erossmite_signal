// Edge-safe (used by middleware): only `jose`, no node:crypto, no database.
import { SignJWT, compactVerify, jwtVerify } from "jose";
import type { Role } from "./types";

export const COOKIE = "xs_session";

const DAY = 24 * 60 * 60;
/**
 * Session lifetime per role (seconds). idle: logged out after this long without a visit.
 * max: hard limit from login, then log in with Telegram again. Admin is shorter: settings control the live bot.
 */
export const SESSION_LIMITS: Record<Role, { idle: number; max: number }> = {
  admin: { idle: 7 * DAY, max: 30 * DAY },
  viewer: { idle: 30 * DAY, max: 90 * DAY },
};

/**
 * The cookie's signed token is valid for ACCESS_TTL only. While the session row in the database is alive
 * (limits above), the page renews it silently at /api/login/refresh. Short tokens matter because cached data
 * routes are served by the CDN after the middleware's token check alone, without the database check.
 */
export const ACCESS_TTL = 10 * 60;

export interface Session {
  uid: string; // users.id
  role: Role; // role at login time (middleware routing only); route handlers use the database role
  sid: string; // random session key; the database stores only its hash (table `sessions`)
}

function key(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET missing or too short");
  return new TextEncoder().encode(secret);
}

export async function createSession(s: Session): Promise<string> {
  return new SignJWT({ role: s.role, sid: s.sid })
    .setSubject(s.uid)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL}s`)
    .sign(key());
}

function shape(payload: Record<string, unknown>): Session | null {
  const { sub: uid, role, sid } = payload;
  if (typeof uid !== "string" || !/^\d{1,19}$/.test(uid)) return null;
  if (role !== "admin" && role !== "viewer") return null;
  if (typeof sid !== "string" || !/^[A-Za-z0-9_-]{20,64}$/.test(sid)) return null;
  return { uid, role, sid };
}

/** Signature + expiry + shape only. Cookies without a session key (older logins) are rejected. */
export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return shape(payload);
  } catch {
    return null;
  }
}

/**
 * Signature + shape, expiry ignored. ONLY for renewing a token (/api/login/refresh, after which the database decides)
 * and for the middleware to send such a visitor there instead of to the login page. Never grants access by itself.
 */
export async function verifyExpiredSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await compactVerify(token, key(), { algorithms: ["HS256"] });
    const data: unknown = JSON.parse(new TextDecoder().decode(payload));
    return data && typeof data === "object" ? shape(data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
