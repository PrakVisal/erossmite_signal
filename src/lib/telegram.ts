// Node-only. Verifies Telegram Login Widget data: https://core.telegram.org/widgets/login#checking-authorization
import { createHash, createHmac } from "node:crypto";
import { safeEqual } from "./secure";

export const MAX_AUTH_AGE_SEC = 60 * 60; // reject logins whose Telegram auth_date is older than 1 hour

export interface TelegramLogin {
  telegram_id: string;
  username: string | null;
  first_name: string | null;
}

type Result = { ok: true; user: TelegramLogin } | { ok: false; error: string };

const KEY_RE = /^[a-z_]{1,32}$/;
const MAX_FIELDS = 12;
const MAX_VALUE_LEN = 512;

/** Short, display-safe copy of a Telegram profile field (or null). */
function clip(v: string | undefined, n: number): string | null {
  const s = (v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return s ? s.slice(0, n) : null;
}

/**
 * Checks shape, hash and freshness. The hash covers every field Telegram sent (except `hash`), so unknown fields
 * are kept in the check string rather than dropped. Never logs anything: the payload and the token stay private.
 */
export function verifyTelegramLogin(body: unknown, botToken: string, nowSec = Math.floor(Date.now() / 1000)): Result {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "invalid login data" };
  const entries = Object.entries(body as Record<string, unknown>);
  if (entries.length < 3 || entries.length > MAX_FIELDS) return { ok: false, error: "invalid login data" };

  const fields: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (!KEY_RE.test(k)) return { ok: false, error: "invalid login data" };
    if (typeof v === "number" && Number.isFinite(v)) fields[k] = String(v);
    else if (typeof v === "string" && v.length <= MAX_VALUE_LEN) fields[k] = v;
    else return { ok: false, error: "invalid login data" };
  }

  const { hash, id, auth_date } = fields;
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, error: "invalid login data" };
  if (!id || !/^[1-9]\d{0,15}$/.test(id) || Number(id) > Number.MAX_SAFE_INTEGER) {
    return { ok: false, error: "invalid login data" };
  }
  if (!auth_date || !/^\d{1,12}$/.test(auth_date)) return { ok: false, error: "invalid login data" };

  const checkString = Object.keys(fields)
    .filter((k) => k !== "hash")
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secret = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString).digest("hex");
  if (!safeEqual(hash, expected)) return { ok: false, error: "Telegram login could not be verified" };

  const age = nowSec - Number(auth_date);
  if (age > MAX_AUTH_AGE_SEC || age < -60) return { ok: false, error: "Telegram login expired, please try again" };

  return {
    ok: true,
    user: { telegram_id: id, username: clip(fields.username, 64), first_name: clip(fields.first_name, 64) },
  };
}
