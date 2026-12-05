// Edge-safe (used by middleware): only `jose`, no node:crypto, no database.
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./types";

export const COOKIE = "xs_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // seconds

export interface Session {
  uid: string; // users.id
  role: Role; // role at login time; route handlers re-check role + active from the database
}

function key(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET missing or too short");
  return new TextEncoder().encode(secret);
}

export async function createSession(s: Session): Promise<string> {
  return new SignJWT({ role: s.role })
    .setSubject(s.uid)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key());
}

/** Signature + expiry + shape only. Old password-login cookies (sub "owner", no role) are rejected. */
export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const uid = payload.sub;
    const role = payload.role;
    if (typeof uid !== "string" || !/^\d{1,19}$/.test(uid)) return null;
    if (role !== "admin" && role !== "viewer") return null;
    return { uid, role };
  } catch {
    return null;
  }
}
