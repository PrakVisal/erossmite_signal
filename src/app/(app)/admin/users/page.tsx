"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import UserDevices from "@/components/UserDevices";
import { canChangeRole, canEditSelfOrManage, canManage, type Actor } from "@/lib/permissions";
import type { AdminUserRow, AppUser } from "@/lib/types";
import { goLogin } from "@/lib/session-client";

type Msg = { kind: "ok" | "err"; text: string } | null;
type RoleF = "all" | "admin" | "viewer";
type StatusF = "all" | "active" | "inactive" | "signup";
type DevicesF = "all" | "online" | "none";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // quick check; the server validates properly

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never");

async function call(url: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json" } });
  if (r.status === 401) {
    goLogin();
    throw new Error("Signed out");
  }
  const j = (await r.json().catch(() => null)) as { error?: string } | null;
  if (!r.ok) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

function who(u: AppUser): string {
  if (u.username) return `@${u.username}`;
  return u.first_name ?? "Not signed in yet";
}

const nameOf = (u: AppUser) => u.email ?? (u.username ? `@${u.username}` : u.first_name) ?? u.telegram_id;

/** Email cell with inline edit (any user, the admin included). */
function EmailCell({ u, disabled, onSave }: { u: AppUser; disabled: boolean; onSave: (email: string | null) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(u.email ?? "");
  const bad = val.trim() !== "" && !EMAIL_RE.test(val.trim());

  if (!editing) {
    return (
      <span className="email-cell">
        {u.email ?? <span className="muted">—</span>}
        <button className="icon-btn" title="Edit email" aria-label={`Edit email of ${nameOf(u)}`} disabled={disabled}
          onClick={() => { setVal(u.email ?? ""); setEditing(true); }}>✎</button>
      </span>
    );
  }
  return (
    <form className="email-edit" onSubmit={async (e) => {
      e.preventDefault();
      if (bad) return;
      if (await onSave(val.trim() || null)) setEditing(false);
    }}>
      <input type="email" autoFocus value={val} maxLength={254} placeholder="name@example.com" aria-invalid={bad}
        onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
      <button className="btn primary sm" disabled={disabled || bad}>Save</button>
      <button type="button" className="btn ghost sm" onClick={() => setEditing(false)}>Cancel</button>
    </form>
  );
}

export default function UsersPage() {
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [me, setMe] = useState<Actor | null>(null); // who is looking (decides which buttons show; the server re-checks)
  const [open, setOpen] = useState<string | null>(null); // user id whose devices are shown
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null); // id of the row being changed, or "add"
  const [tgId, setTgId] = useState("");
  const [email, setEmail] = useState("");
  // search + filters (client-side: the list is at most 500 rows)
  const [query, setQuery] = useState("");
  const [roleF, setRoleF] = useState<RoleF>("all");
  const [statusF, setStatusF] = useState<StatusF>("all");
  const [devicesF, setDevicesF] = useState<DevicesF>("all");

  const load = useCallback(async () => {
    try {
      const j = (await call("/api/admin/users")) as { users: AdminUserRow[]; me: Actor };
      setUsers(j.users);
      setMe(j.me);
    } catch (e) {
      setMsg({ kind: "err", text: `Can’t load users: ${e instanceof Error ? e.message : "error"}` });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    if (!users) return null;
    const needle = query.trim().toLowerCase().replace(/^@/, "");
    return users.filter((u) => {
      if (roleF !== "all" && u.role !== roleF) return false;
      if (statusF === "active" && !u.active) return false;
      if (statusF === "inactive" && u.active) return false;
      if (statusF === "signup" && !(u.signup && !u.active)) return false;
      if (devicesF === "online" && u.sessions === 0) return false;
      if (devicesF === "none" && u.sessions > 0) return false;
      if (!needle) return true;
      return [u.email, u.username, u.first_name, u.telegram_id].some((f) => f?.toLowerCase().includes(needle));
    });
  }, [users, query, roleF, statusF, devicesF]);

  const filtered = query.trim() !== "" || roleF !== "all" || statusF !== "all" || devicesF !== "all";
  const clearFilters = () => {
    setQuery("");
    setRoleF("all");
    setStatusF("all");
    setDevicesF("all");
  };

  async function run(key: string, fn: () => Promise<unknown>, ok: string): Promise<boolean> {
    setBusy(key);
    setMsg(null);
    let done = false;
    try {
      await fn();
      done = true;
      setMsg({ kind: "ok", text: ok });
      await load();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Request failed" });
    }
    setBusy(null);
    return done;
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const id = tgId.trim();
    run("add", () => call("/api/admin/users", {
      method: "POST", body: JSON.stringify({ telegram_id: id, email: email.trim() || null }),
    }), `Added ${id} as viewer.`).then((done) => {
      if (!done) return;
      setTgId("");
      setEmail("");
    });
  }

  const saveEmail = (u: AppUser, value: string | null) =>
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ email: value }) }),
      value ? `Email of ${u.telegram_id} set to ${value}.` : `Email of ${u.telegram_id} removed.`);

  const setActive = (u: AppUser, active: boolean) =>
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ active }) }),
      `${nameOf(u)} ${active ? (u.signup ? "approved. The bot has told them." : "reactivated") : "deactivated and logged out on every device"}.`);

  const setRole = (u: AppUser, role: "admin" | "viewer") => {
    const text = role === "admin"
      ? `Make ${nameOf(u)} an admin? They can change bot settings and manage viewers. They must log in again.`
      : `Make ${nameOf(u)} a viewer? They lose admin rights at once and must log in again.`;
    if (!window.confirm(text)) return;
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ role }) }),
      `${nameOf(u)} is now ${role === "admin" ? "an admin" : "a viewer"} (logged out on every device).`);
  };

  const remove = (u: AppUser) => {
    if (!window.confirm(`Delete ${nameOf(u)}? They lose access at once.`)) return;
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "DELETE" }), `${nameOf(u)} deleted.`);
  };

  const validId = /^[1-9]\d{0,15}$/.test(tgId.trim());
  const badEmail = email.trim() !== "" && !EMAIL_RE.test(email.trim());

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="h1">Users</h1>
          <p className="muted small">Who can sign in with Telegram. Viewers can see signals, history and the chart; only the admin can change settings.
            New people register in the login bot with their broker email and wait here until you approve them.</p>
        </div>
      </div>

      {msg && <div className={`banner ${msg.kind === "ok" ? "ok" : "err"}`}>{msg.text}</div>}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Add a viewer</h2>
            <p className="muted small">
              The numeric Telegram user ID (not the @username). They get it by pressing Start in the login bot.
            </p>
          </div>
        </div>
        <form className="user-add" onSubmit={add}>
          <label className="field">
            <span className="field-label">Telegram ID</span>
            <input inputMode="numeric" placeholder="e.g. 123456789" value={tgId} maxLength={16}
              onChange={(e) => setTgId(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label className="field">
            <span className="field-label">Email (optional)</span>
            <input type="email" placeholder="name@example.com" value={email} maxLength={254} aria-invalid={badEmail}
              onChange={(e) => setEmail(e.target.value)} />
            {badEmail && <span className="field-hint err-text">Not a valid email address</span>}
          </label>
          <button className="btn primary" disabled={!validId || badEmail || busy !== null}>
            {busy === "add" ? "Adding…" : "Add viewer"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>All users</h2>
          <span className="muted small">
            {!users ? "Loading…" : filtered ? `${shown?.length ?? 0} of ${users.length} users` : `${users.length} users`}
          </span>
        </div>

        <div className="user-filters">
          <input type="search" className="search" placeholder="Search email, @username, name or Telegram ID"
            value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search users" />
          <select className="select" value={roleF} onChange={(e) => setRoleF(e.target.value as RoleF)} aria-label="Role filter">
            <option value="all">All roles</option>
            <option value="admin">Admin</option>
            <option value="viewer">Viewer</option>
          </select>
          <select className="select" value={statusF} onChange={(e) => setStatusF(e.target.value as StatusF)} aria-label="Status filter">
            <option value="all">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
            <option value="signup">Waiting for approval</option>
          </select>
          <select className="select" value={devicesF} onChange={(e) => setDevicesF(e.target.value as DevicesF)} aria-label="Devices filter">
            <option value="all">Any devices</option>
            <option value="online">Logged in somewhere</option>
            <option value="none">Not logged in</option>
          </select>
          {filtered && <button className="btn ghost sm" onClick={clearFilters}>Clear</button>}
        </div>

        <div className="table-wrap">
          <table className="tbl users">
            <thead>
              <tr>
                <th>Email</th><th>Telegram</th><th>Telegram ID</th><th>Role</th><th>Status</th><th>Last login</th><th>Devices</th>
                <th className="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown?.map((u) => (
                <Fragment key={u.id}>
                  <tr className={u.active ? "" : "off-row"}>
                    <td>
                      {me && canEditSelfOrManage(me, u)
                        ? <EmailCell u={u} disabled={busy !== null} onSave={(v) => saveEmail(u, v)} />
                        : u.email ?? <span className="muted">—</span>}
                    </td>
                    <td>{who(u)}</td>
                    <td className="mono">{u.telegram_id}</td>
                    <td>
                      <span className={`role ${u.owner ? "owner" : u.role}`}>
                        {u.owner ? "Owner" : u.role === "admin" ? "Admin" : "Viewer"}
                      </span>
                      {me?.uid === u.id && <span className="muted small"> (you)</span>}
                    </td>
                    <td>{u.active ? "Active" : u.signup ? <span className="act accent">Waiting for approval</span> : "Deactivated"}</td>
                    <td className="muted">{when(u.last_login)}</td>
                    <td>
                      <button className={`btn ghost sm ${open === u.id ? "on" : ""}`} aria-expanded={open === u.id}
                        onClick={() => setOpen(open === u.id ? null : u.id)}>
                        {u.sessions} {u.sessions === 1 ? "device" : "devices"} {open === u.id ? "▴" : "▾"}
                      </button>
                    </td>
                    <td>
                      {me && (canManage(me, u) || canChangeRole(me, u)) ? (
                        <div className="row-actions">
                          {canChangeRole(me, u) && (
                            <button className="btn ghost sm" disabled={busy !== null}
                              onClick={() => setRole(u, u.role === "admin" ? "viewer" : "admin")}>
                              {u.role === "admin" ? "Make viewer" : "Make admin"}
                            </button>
                          )}
                          {canManage(me, u) && (
                            <>
                              <button className="btn ghost sm" disabled={busy !== null} onClick={() => setActive(u, !u.active)}>
                                {u.active ? "Deactivate" : u.signup ? "Approve" : "Reactivate"}
                              </button>
                              <button className="btn ghost sm danger" disabled={busy !== null} onClick={() => remove(u)}>Delete</button>
                            </>
                          )}
                        </div>
                      ) : (
                        <span className="muted small">
                          {u.owner ? "Set by server (ADMIN_TELEGRAM_ID)" : me?.uid === u.id ? "Your account" : "Owner only"}
                        </span>
                      )}
                    </td>
                  </tr>
                  {open === u.id && (
                    <tr className="devices-row">
                      <td colSpan={8}>
                        <UserDevices userId={u.id} name={nameOf(u)} onChange={load} canRevoke={!!me && canEditSelfOrManage(me, u)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {users && users.length === 0 && (
                <tr><td colSpan={8} className="empty-cell">No users yet. Set ADMIN_TELEGRAM_ID on the server.</td></tr>
              )}
              {users && users.length > 0 && shown?.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    No users match these filters. <button className="link" onClick={clearFilters}>Clear filters</button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="muted small note">
          The Owner is the Telegram ID in ADMIN_TELEGRAM_ID (server setting) and cannot be changed here. Only the Owner
          can make or remove admins. Admins manage viewers and settings. Every change is recorded in Activity.
        </p>
      </section>
    </>
  );
}
