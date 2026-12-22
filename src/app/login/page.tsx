import { CommunityButtons } from "@/components/Community";
import MemberCount from "@/components/MemberCount";
import TelegramLogin from "@/components/TelegramLogin";
import { countMembers } from "@/lib/store";

// The member count is public here on purpose (only the number). Cached 5 minutes, so visitors do not hit the database.
export const revalidate = 300;

export default async function LoginPage() {
  const members = await countMembers();
  return (
    <div className="login-wrap">
      <div className="login-card">
        {/* eslint-disable-next-line @next/next/no-img-element -- static logo, also shown before login */}
        <img src="/brand/logo.png" alt="Eros Smith logo" width={74} height={120} className="login-logo" />
        <h1>ErosSmite Signals</h1>
        <p className="muted">Private dashboard. Sign in with your Telegram account.</p>
        <TelegramLogin />
        <MemberCount count={members} className="login-members" suffix="already inside" />
        <p className="muted small">
          New here? Press Log in with Telegram and send the bot the email of your broker account. An admin activates your access.
        </p>
        <CommunityButtons />
      </div>
    </div>
  );
}
