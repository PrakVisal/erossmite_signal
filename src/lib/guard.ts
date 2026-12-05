// Node-only (route handlers, server components). Do not import from middleware.
import { cookies } from "next/headers";
import { COOKIE, verifySession } from "./auth";
import { fail } from "./secure";
import { getUserAccess } from "./store";
import type { Role } from "./types";

export interface CurrentUser {
  uid: string;
  role: Role; // from the database, not from the cookie
}

/**
 * The cookie proves who the user is; the database decides what they may do *now*.
 * Returns null when there is no valid session, the user was deleted, or deactivated.
 */
export async function currentUser(): Promise<CurrentUser | null> {
  const s = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const row = await getUserAccess(s.uid);
  if (!row || !row.active) return null;
  return { uid: s.uid, role: row.role };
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
