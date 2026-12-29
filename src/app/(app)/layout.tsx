import { redirect } from "next/navigation";
import Header from "@/components/Header";
import MemberCount from "@/components/MemberCount";
import PausedBar from "@/components/PausedBar";
import RoleProvider from "@/components/RoleProvider";
import SessionKeeper from "@/components/SessionKeeper";
import { currentUser } from "@/lib/guard";
import { countMembers } from "@/lib/store";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Every page load re-checks the user in the database (deleted / deactivated -> back to login).
  const user = await currentUser();
  if (!user) redirect("/login");
  const members = await countMembers();

  return (
    <>
      <Header role={user.role} members={<MemberCount count={members} className="pill members" />} />
      <main className="page"><RoleProvider role={user.role}>{children}</RoleProvider></main>
      <footer className="foot">
        Signals come from automated rules and from analyst calls added by the team. Not financial advice. Results unproven.
      </footer>
      <PausedBar />
      <SessionKeeper />
    </>
  );
}
