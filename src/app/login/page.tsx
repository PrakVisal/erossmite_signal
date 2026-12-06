import TelegramLogin from "@/components/TelegramLogin";

export default function LoginPage() {
  return (
    <div className="login-wrap">
      <div className="login-card">
        {/* eslint-disable-next-line @next/next/no-img-element -- static logo, also shown before login */}
        <img src="/brand/logo.png" alt="Eros Smith logo" width={74} height={120} className="login-logo" />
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
