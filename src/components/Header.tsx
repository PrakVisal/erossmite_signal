"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { usePoll } from "@/hooks/usePoll";
import { ageLabel, fmtPrice } from "@/lib/format";
import type { Role, StatusResponse } from "@/lib/types";

const NAV: { href: string; label: string; admin?: boolean }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/history", label: "History" },
  { href: "/settings", label: "Settings", admin: true },
  { href: "/admin/users", label: "Users", admin: true },
  { href: "/admin/activity", label: "Activity", admin: true },
];

function botState(s: StatusResponse | null): { cls: string; text: string } {
  if (!s) return { cls: "never", text: "Checking bot…" };
  if (!s.heartbeat || s.age_sec === null)
    return { cls: "never", text: "Bot never connected" };
  const { interval, in_session } = s.heartbeat;
  if (s.age_sec > interval * 2.5 + 10)
    return {
      cls: "offline",
      text: `Bot offline · seen ${ageLabel(s.age_sec)} ago`,
    };
  if (!in_session) return { cls: "idle", text: "Bot idle · session closed" };
  return { cls: "online", text: "Bot online" };
}

export default function Header({ role }: { role: Role }) {
  const path = usePathname();
  const router = useRouter();
  const { data } = usePoll<StatusResponse>("/api/status", 5000);
  const st = botState(data);
  const nav = useRef<HTMLElement>(null);

  // On a phone the menu scrolls sideways: keep the current page's link in view.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>("a.active");
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  const hb = data?.heartbeat;

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <header className="topbar">
      <div className="topbar-in">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed */}
          <img src="/brand/logo-128.png" alt="" width={20} height={32} className="brand-logo" />
          <span>
            ErosSmite <em>Signals</em>
          </span>
        </Link>

        <nav className="nav" ref={nav} aria-label="Main">
          {NAV.filter((n) => !n.admin || role === "admin").map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={path === n.href ? "active" : ""}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="topbar-right">
          {hb && hb.bid !== null && (
            <span className="price mono" title="Last price reported by the bot">
              {fmtPrice(hb.bid)}
            </span>
          )}
          {role === "viewer" && <span className="pill" title="Read-only access">Viewer</span>}
          <span className={`pill ${st.cls}`}>
            <i />
            {st.text}
          </span>
          <button className="btn ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
