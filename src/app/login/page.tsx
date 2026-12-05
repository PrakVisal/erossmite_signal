import TelegramLogin from "@/components/TelegramLogin";

export const dynamic = "force-dynamic"; // read the bot name at request time

export default function LoginPage() {
  // The bot *name* is public (it is shown in the widget). The bot *token* never leaves the server.
  const raw = process.env.TELEGRAM_LOGIN_BOT_NAME ?? "";
  const botName = /^[A-Za-z0-9_]{5,32}$/.test(raw) ? raw : null;

  return (
    <div className="login-wrap">
      <div className="login-card">
        <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="9" width="4" height="9" rx="1" fill="#2ebd85" />
          <rect x="10" y="4" width="4" height="12" rx="1" fill="#e8b84a" />
          <rect x="17" y="7" width="4" height="10" rx="1" fill="#f6465d" />
        </svg>
        <h1>ErosSmite Signals</h1>
        <p className="muted">Private dashboard. Sign in with your Telegram account.</p>
        {botName ? (
          <TelegramLogin botName={botName} />
        ) : (
          <div className="banner err">Login is not configured: set TELEGRAM_LOGIN_BOT_NAME on the server.</div>
        )}
        <p className="muted small">Access is by invitation. Send your numeric Telegram ID to the admin to be added.</p>
      </div>
    </div>
  );
}
