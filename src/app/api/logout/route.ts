import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, verifyExpiredSession } from "@/lib/auth";
import { sha256 } from "@/lib/secure";
import { deleteSessionByHash } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Ends the session on the server too, so the cookie is useless even if it was copied. */
export async function POST() {
  // an expired token still names the session to end
  const s = await verifyExpiredSession((await cookies()).get(COOKIE)?.value);
  if (s) await deleteSessionByHash(sha256(s.sid)).catch(() => undefined);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
