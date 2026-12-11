// Node-only helpers (route handlers). Do not import from middleware.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** URL-safe random string (also fits Telegram's /start parameter: A-Z a-z 0-9 _ -, max 64). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Returns a Response to send back when the bot's bearer token is wrong, or null when it is fine. */
export function botAuth(req: Request): Response | null {
  const key = process.env.INGEST_API_KEY;
  if (!key) return Response.json({ error: "INGEST_API_KEY is not configured on the server" }, { status: 500 });
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqual(token, key) ? null : Response.json({ error: "unauthorized" }, { status: 401 });
}

export const noStore = { "Cache-Control": "no-store" };

/**
 * For GET routes whose answer is the SAME for every logged-in viewer (signals, stats, candles, status, snapshot):
 * Vercel's CDN may serve it for 15 s (+30 s stale while it refreshes), so 100 viewers cost about what 1 costs.
 * Browsers and other proxies never store it. A CDN hit skips the route's database check: only the middleware's
 * 10-minute token check runs. NEVER use this for per-user or admin data.
 */
export const sharedCache = {
  "Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
};

export function fail(error: string, status = 400): Response {
  return Response.json({ error }, { status, headers: noStore });
}

/** Client IP as seen by the platform proxy (Vercel sets x-forwarded-for / x-real-ip). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || req.headers.get("x-real-ip") || "unknown").slice(0, 64);
}

/**
 * Fixed-window limiter in memory. Per server instance only (serverless instances do not share it), so it slows
 * down guessing but is not a hard global cap. Returns the seconds to wait, or 0 when the call is allowed.
 */
export function rateLimit(bucket: Map<string, { n: number; reset: number }>, key: string, max: number, windowMs: number): number {
  const now = Date.now();
  if (bucket.size > 5000) for (const [k, v] of bucket) if (v.reset <= now) bucket.delete(k); // keep memory bounded
  const e = bucket.get(key);
  if (!e || e.reset <= now) {
    bucket.set(key, { n: 1, reset: now + windowMs });
    return 0;
  }
  e.n += 1;
  return e.n > max ? Math.ceil((e.reset - now) / 1000) : 0;
}
