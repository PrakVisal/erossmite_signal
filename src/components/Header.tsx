"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import BotPill from "@/components/BotStatus";
import { usePoll } from "@/hooks/usePoll";
import type { Role, StatusResponse } from "@/lib/types";

const NAV: { href: string; label: string; admin?: boolean }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/history", label: "History" },
  { href: "/admin/manual", label: "Send signal", admin: true },
  { href: "/settings", label: "Settings", admin: true },
  { href: "/admin/users", label: "Users", admin: true },
  { href: "/admin/activity", label: "Activity", admin: true },
];

export default function Header({ role, members }: { role: Role; members?: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  // The dashboard shows the bot status in its own price row (and polls it there); other pages show it here.
  const onDashboard = path === "/";
  const { data } = usePoll<StatusResponse>(onDashboard ? null : "/api/status", 15000);
  const nav = useRef<HTMLElement>(null);

  // On a phone the menu scrolls sideways: keep the current page's link in view.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>("a.active");
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed */}
          <img src="/brand/logo-128.png" alt="" width={16} height={26} className="brand-logo" />
          <span>ErosSmite Signals</span>
        </Link>

        <nav className="nav" ref={nav} aria-label="Main">
          {NAV.filter((n) => !n.admin || role === "admin").map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={path === n.href ? "active" : ""}
              aria-current={path === n.href ? "page" : undefined}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="topbar-right">
          {!onDashboard && <BotPill status={data} />}
          {members}
          {role === "viewer" && <span className="pill" title="Read-only access">Viewer</span>}
          <button className="btn" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
