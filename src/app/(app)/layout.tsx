import { redirect } from "next/navigation";
import Header from "@/components/Header";
import { currentUser } from "@/lib/guard";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Every page load re-checks the user in the database (deleted / deactivated -> back to login).
  const user = await currentUser();
  if (!user) redirect("/login");

  return (
    <>
      <Header role={user.role} />
      <main className="page">{children}</main>
      <footer className="foot">
        Rule-based signals for decision support, not financial advice. Trading with risk management.
      </footer>
    </>
  );
}
