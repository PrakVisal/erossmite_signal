// Node-only. Deep-link login helpers + a minimal Telegram Bot API client for the LOGIN bot
// (TELEGRAM_LOGIN_BOT_TOKEN). The signal bot in backend/ is separate and not touched by this.
import { createHash, randomBytes } from "node:crypto";

export const LOGIN_TTL_SEC = 5 * 60;
export const LOGIN_COOKIE = "xs_login"; // httpOnly: the browser secret of a pending login

/** URL-safe random string (fits Telegram's /start parameter: A-Z a-z 0-9 _ -, max 64). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Short code shown in the browser and in Telegram, so the user can see both belong together. */
export function randomCode(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
  const b = randomBytes(4);
  return Array.from(b, (x) => abc[x % abc.length]).join("");
}

export function loginBotName(): string | null {
  const n = process.env.TELEGRAM_LOGIN_BOT_NAME ?? "";
  return /^[A-Za-z0-9_]{5,32}$/.test(n) ? n : null;
}

/**
 * Calls a Bot API method. Returns false on any failure. Never logs: the URL contains the bot token.
 */
export async function tgCall(method: string, body: Record<string, unknown>): Promise<boolean> {
  const token = process.env.TELEGRAM_LOGIN_BOT_TOKEN;
  if (!token) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Plain text only (no parse_mode), so nothing in the message can be interpreted as markup. */
export function sendText(chatId: number, text: string, buttons?: { text: string; data: string }[]) {
  return tgCall("sendMessage", {
    chat_id: chatId,
    text,
    ...(buttons ? { reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, callback_data: b.data }))] } } : {}),
  });
}
