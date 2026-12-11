import { redirect } from "next/navigation";
import Header from "@/components/Header";
import MemberCount from "@/components/MemberCount";
import PausedBar from "@/components/PausedBar";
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
      <main className="page">{children}</main>
      <footer className="foot">
        Automated rule-based signals · not financial advice · results unproven
      </footer>
      <PausedBar />
      <SessionKeeper />
    </>
  );
}
