"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuditEntry } from "@/lib/types";
import { goLogin } from "@/lib/session-client";

const ACTIONS: Record<string, { label: string; cls: string }> = {
  "login": { label: "Logged in", cls: "" },
  "user.add": { label: "Added user", cls: "ok" },
  "user.register": { label: "Signed up in the bot", cls: "accent" },
  "user.delete": { label: "Deleted user", cls: "bad" },
  "user.activate": { label: "Reactivated", cls: "ok" },
  "user.deactivate": { label: "Deactivated", cls: "bad" },
  "user.role": { label: "Changed role", cls: "accent" },
  "user.email": { label: "Changed email", cls: "" },
  "session.revoke": { label: "Logged out a device", cls: "" },
  "session.revoke_all": { label: "Logged out everywhere", cls: "bad" },
  "settings.update": { label: "Changed settings", cls: "accent" },
  "manual.send": { label: "Sent a signal by hand", cls: "accent" },
  "manual.open": { label: "Manual signal is live", cls: "ok" },
  "manual.pending": { label: "Manual limit is waiting", cls: "ok" },
  "manual.filled": { label: "Manual limit filled", cls: "ok" },
  "manual.not_filled": { label: "Manual limit not filled", cls: "" },
  "manual.cancel": { label: "Asked to cancel a signal", cls: "" },
  "manual.cancelled": { label: "Manual signal cancelled", cls: "bad" },
  "manual.rejected": { label: "Manual signal refused", cls: "bad" },
};
type Group = "all" | "login" | "user" | "session" | "settings" | "manual";

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function ActivityPage() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>("all");
  const [query, setQuery] = useState("");

  const load = useCallback(async (before?: string) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/audit?limit=100${before ? `&before=${before}` : ""}`, { cache: "no-store" });
      if (r.status === 401) return void goLogin();
      const j = (await r.json().catch(() => null)) as { entries?: AuditEntry[]; more?: boolean; error?: string } | null;
      if (!r.ok || !j?.entries) throw new Error(j?.error ?? `HTTP ${r.status}`);
      setEntries((prev) => (before && prev ? [...prev, ...j.entries!] : j.entries!));
      setMore(!!j.more);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Can’t load activity");
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    if (!entries) return null;
    const needle = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (group !== "all" && !(e.action === group || e.action.startsWith(group + "."))) return false;
      if (!needle) return true;
      return [e.actor, e.target, e.detail].some((f) => f?.toLowerCase().includes(needle));
    });
  }, [entries, group, query]);

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="h1">Activity</h1>
          <p className="muted small">Who did what, newest first: logins, user changes, device logouts, settings and manual signals. Kept for 180 days.</p>
        </div>
        <button className="btn ghost" disabled={busy} onClick={() => load()}>{busy ? "Loading…" : "Refresh"}</button>
      </div>

      {error && <div className="banner err">{error}</div>}

      <section className="panel">
        <div className="user-filters">
          <input type="search" className="search" placeholder="Search person, target or details"
            value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search activity" />
          <select className="select" value={group} onChange={(e) => setGroup(e.target.value as Group)} aria-label="Type filter">
            <option value="all">All activity</option>
            <option value="login">Logins</option>
            <option value="user">User changes</option>
            <option value="session">Device logouts</option>
            <option value="settings">Settings</option>
            <option value="manual">Manual signals</option>
          </select>
          {(query || group !== "all") && (
            <button className="btn ghost sm" onClick={() => { setQuery(""); setGroup("all"); }}>Clear</button>
          )}
        </div>

        <div className="table-wrap">
          <table className="tbl activity">
            <thead>
              <tr><th>When</th><th>Who</th><th>What</th><th>User</th><th>Details</th></tr>
            </thead>
            <tbody>
              {shown?.map((e) => {
                const a = ACTIONS[e.action] ?? { label: e.action, cls: "" };
                return (
                  <tr key={e.id}>
                    <td className="muted">{when(e.at)}</td>
                    <td>{e.actor}</td>
                    <td><span className={`act ${a.cls}`}>{a.label}</span></td>
                    <td>{e.target ?? <span className="muted">—</span>}</td>
                    <td className="detail-cell mono">{e.detail ?? ""}</td>
                  </tr>
                );
              })}
              {shown && shown.length === 0 && (
                <tr><td colSpan={5} className="empty-cell">{entries?.length ? "Nothing matches these filters." : "No activity yet."}</td></tr>
              )}
              {!entries && !error && <tr><td colSpan={5} className="empty-cell">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
        {more && entries && (
          <div className="note-row">
            <button className="btn ghost sm" disabled={busy} onClick={() => load(entries[entries.length - 1].id)}>
              {busy ? "Loading…" : "Load older"}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
