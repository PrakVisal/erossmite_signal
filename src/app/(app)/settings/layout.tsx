import { redirect } from "next/navigation";
import { currentUser } from "@/lib/guard";

/** Settings are admin only (viewers are also redirected by the middleware; this re-checks the database role). */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (user?.role !== "admin") redirect("/");
  return children;
}
