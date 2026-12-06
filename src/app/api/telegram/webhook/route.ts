import { fail, safeEqual } from "@/lib/secure";
import {
  claimLoginRequest, decideLoginRequest, getUserByTelegramId, rejectLoginToken, touchLogin,
} from "@/lib/store";
import { sendText, sha256, tgCall } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;
const START_RE = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{20,64}))?\s*$/;
const DATA_RE = /^(ok|no):(\d{1,18})$/;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const tgId = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
const str = (v: unknown, n: number): string | null =>
  typeof v === "string" && v.trim() ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : null;

const ok = () => Response.json({ ok: true });

/**
 * Telegram -> login bot updates (public path; authenticated by the secret_token set with setWebhook).
 * Handles "/start <token>" (deep-link login) and the Confirm / Cancel buttons. Never logs the update.
 */
export async function POST(req: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) return fail("not configured", 500);
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token") ?? "", expected)) return fail("unauthorized", 401);

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY) return ok();
  let update: Obj | null;
  try {
    update = obj(JSON.parse(raw));
  } catch {
    return ok();
  }
  if (!update) return ok();

  // Always answer 200 so Telegram does not retry; failures just mean the user tries again.
  try {
    const msg = obj(update.message);
    if (msg) await onMessage(msg);
    const cb = obj(update.callback_query);
    if (cb) await onButton(cb);
  } catch {
    /* swallow: no details to Telegram, nothing logged */
  }
  return ok();
}

async function onMessage(msg: Obj): Promise<void> {
  const chat = obj(msg.chat);
  const from = obj(msg.from);
  const uid = tgId(from?.id);
  if (!chat || chat.type !== "private" || !uid || from?.is_bot === true) return;
  const m = typeof msg.text === "string" ? START_RE.exec(msg.text) : null;

  if (!m || !m[1]) {
    await sendText(uid,
      `Your Telegram ID is ${uid}.\n\nTo sign in, open the ErosSmite Signals website and click "Log in with Telegram". ` +
      `New here? Send this ID to the admin to get access.`);
    return;
  }

  const tokenHash = sha256(m[1]);
  const user = await getUserByTelegramId(String(uid));
  if (!user || !user.active) {
    await rejectLoginToken(tokenHash);
    await sendText(uid, `This Telegram account is not allowed.\n\nYour Telegram ID is ${uid}. Send it to the admin to get access.`);
    return;
  }

  const req = await claimLoginRequest(tokenHash, String(uid));
  if (!req) {
    await sendText(uid, `This login link has expired or was already used. Go back to the website and click "Log in with Telegram" again.`);
    return;
  }
  await sendText(uid,
    `Log in to ErosSmite Signals on the web?\n\nCode: ${req.code}\nIt must match the code shown on the website.\n\n` +
    `Only confirm if you just clicked "Log in with Telegram" yourself.`,
    [{ text: "✅ Confirm", data: `ok:${req.id}` }, { text: "✖ Cancel", data: `no:${req.id}` }]);
}

async function onButton(cb: Obj): Promise<void> {
  const from = obj(cb.from);
  const uid = tgId(from?.id);
  const cbId = typeof cb.id === "string" ? cb.id.slice(0, 128) : null;
  const msg = obj(cb.message);
  const chatId = tgId(obj(msg?.chat)?.id);
  const messageId = typeof msg?.message_id === "number" ? msg.message_id : null;
  const m = typeof cb.data === "string" ? DATA_RE.exec(cb.data) : null;
  if (!uid || !cbId || !m) return;

  let reply = "This login request has expired. Start again on the website.";
  const approve = m[1] === "ok";
  const user = await getUserByTelegramId(String(uid));
  if (!user || !user.active) {
    await decideLoginRequest(m[2], String(uid), false);
    reply = "This Telegram account is not allowed.";
  } else if (await decideLoginRequest(m[2], String(uid), approve)) {
    if (approve) await touchLogin(user.id, str(from?.username, 64), str(from?.first_name, 64));
    reply = approve ? "✅ Logged in. You can go back to the website." : "Login cancelled.";
  }

  await tgCall("answerCallbackQuery", { callback_query_id: cbId, text: reply.slice(0, 190) });
  if (chatId && messageId) await tgCall("editMessageText", { chat_id: chatId, message_id: messageId, text: reply });
}
