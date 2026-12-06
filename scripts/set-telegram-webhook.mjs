// Registers the login bot's webhook with Telegram. Run once after deploying (and again if the domain changes):
//   node --env-file=.env scripts/set-telegram-webhook.mjs https://your-site.vercel.app
// Needs TELEGRAM_LOGIN_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env (the SAME values as in Vercel).
// Prints only Telegram's ok/description; never the token or the secret.
const base = (process.argv[2] ?? "").replace(/\/+$/, "");
const token = process.env.TELEGRAM_LOGIN_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(base)) {
  console.error("Usage: node --env-file=.env scripts/set-telegram-webhook.mjs https://your-site.vercel.app");
  process.exit(1);
}
if (!token || !secret || !/^[A-Za-z0-9_-]{16,256}$/.test(secret)) {
  console.error("Set TELEGRAM_LOGIN_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET (16+ chars: A-Z a-z 0-9 _ -) in .env first.");
  process.exit(1);
}

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  }).then((r) => r.json());

const set = await api("setWebhook", {
  url: `${base}/api/telegram/webhook`,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
});
console.log("setWebhook:", set.ok ? "ok" : "FAILED", set.description ?? "");

const info = await api("getWebhookInfo");
const r = info.result ?? {};
console.log("webhook url:", r.url || "(none)");
console.log("pending updates:", r.pending_update_count ?? "?");
if (r.last_error_message) console.log("last error:", r.last_error_message);
