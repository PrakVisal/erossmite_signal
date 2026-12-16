// Node-only. Signs the short-lived token for the bot's live price stream (backend/live_server.py verifies it).
import { createHmac } from "node:crypto";
import type { QueuedManual } from "./types";

export const LIVE_TOKEN_TTL = 300; // 5 min: a logged-out or deactivated user loses the stream within this time

/** The stream's public https address, or null when the live stream is not set up. */
export function liveStreamUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_LIVE_URL?.replace(/\/+$/, "") ?? "";
  const secret = process.env.LIVE_STREAM_SECRET ?? "";
  return /^https:\/\/[a-z0-9.-]+$/i.test(url) && secret.length >= 32 ? url : null;
}

/** v1.<user id>.<expiry>.<base64url HMAC-SHA256 of "v1.<user id>.<expiry>"> */
export function signLiveToken(uid: string, now = Date.now()): { token: string; expires_in: number } {
  const exp = Math.floor(now / 1000) + LIVE_TOKEN_TTL;
  const body = `v1.${uid}.${exp}`;
  const sig = createHmac("sha256", process.env.LIVE_STREAM_SECRET ?? "").update(body).digest("base64url");
  return { token: `${body}.${sig}`, expires_in: LIVE_TOKEN_TTL };
}

/**
 * A manual signal for the bot's POST /manual: m1.<base64url JSON>.<HMAC>. Only for admins (guard("admin") first).
 * The signal is inside the signed part, so the browser that carries it cannot change it.
 */
export function signManualToken(m: QueuedManual): string {
  const body = `m1.${Buffer.from(JSON.stringify(m)).toString("base64url")}`;
  return `${body}.${createHmac("sha256", process.env.LIVE_STREAM_SECRET ?? "").update(body).digest("base64url")}`;
}
