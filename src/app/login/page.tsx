import TelegramLogin from "@/components/TelegramLogin";

export default function LoginPage() {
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
        <TelegramLogin />
        <p className="muted small">
          Access is by invitation. Don’t know your Telegram ID? Press Start in the login bot and it replies with it.
        </p>
      </div>
    </div>
  );
}
