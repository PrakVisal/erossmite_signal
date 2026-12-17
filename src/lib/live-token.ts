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
  const { order_type: type, entry, valid_min, ...rest } = m;
  // a limit has no `price`, so a bot that does not know limits yet refuses it instead of sending a market signal
  return signJob(type === "limit" ? { ...rest, type, entry, valid_min } : { ...rest, type, price: entry });
}

/** Asks the bot to cancel a pending limit. Admins only, like signManualToken. */
export function signCancelToken(id: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + 60;
  return signJob({ type: "cancel", id, job: `cancel-${id}-${now}`, exp });
}

function signJob(job: object): string {
  const body = `m1.${Buffer.from(JSON.stringify(job)).toString("base64url")}`;
  return `${body}.${createHmac("sha256", process.env.LIVE_STREAM_SECRET ?? "").update(body).digest("base64url")}`;
}
