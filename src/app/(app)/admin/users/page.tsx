"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import UserDevices from "@/components/UserDevices";
import type { AdminUserRow, AppUser } from "@/lib/types";

type Msg = { kind: "ok" | "err"; text: string } | null;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never");

async function call(url: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json" } });
  if (r.status === 401) {
    window.location.href = "/login";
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

export default function UsersPage() {
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null); // user id whose devices are shown
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null); // id of the row being changed, or "add"
  const [tgId, setTgId] = useState("");
  const [label, setLabel] = useState("");

  const load = useCallback(async () => {
    try {
      const j = (await call("/api/admin/users")) as { users: AdminUserRow[] };
      setUsers(j.users);
    } catch (e) {
      setMsg({ kind: "err", text: `Can’t load users: ${e instanceof Error ? e.message : "error"}` });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
      method: "POST", body: JSON.stringify({ telegram_id: id, label: label.trim() || null }),
    }), `Added ${id} as viewer.`).then((done) => {
      if (!done) return;
      setTgId("");
      setLabel("");
    });
  }

  const setActive = (u: AppUser, active: boolean) =>
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ active }) }),
      `${u.label ?? u.telegram_id} ${active ? "reactivated" : "deactivated and logged out on every device"}.`);

  const remove = (u: AppUser) => {
    if (!window.confirm(`Delete ${u.label ?? u.telegram_id}? They lose access at once.`)) return;
    run(u.id, () => call(`/api/admin/users/${u.id}`, { method: "DELETE" }), `${u.label ?? u.telegram_id} deleted.`);
  };

  const validId = /^[1-9]\d{0,15}$/.test(tgId.trim());

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="h1">Users</h1>
          <p className="muted small">Who can sign in with Telegram. Viewers can see signals, history and the chart; only the admin can change settings.</p>
        </div>
      </div>

      {msg && <div className={`banner ${msg.kind === "ok" ? "ok" : "err"}`}>{msg.text}</div>}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Add a viewer</h2>
            <p className="muted small">
              The numeric Telegram user ID (not the @username). They can get it from a bot like @userinfobot.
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
            <span className="field-label">Label (optional)</span>
            <input placeholder="e.g. Dara" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <button className="btn gold" disabled={!validId || busy !== null}>{busy === "add" ? "Adding…" : "Add viewer"}</button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>All users</h2>
          <span className="muted small">{users ? `${users.length} users` : "Loading…"}</span>
        </div>
        <div className="table-wrap">
          <table className="tbl users">
            <thead>
              <tr>
                <th>Label</th><th>Telegram</th><th>Telegram ID</th><th>Role</th><th>Status</th><th>Last login</th><th>Devices</th>
                <th className="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((u) => (
                <Fragment key={u.id}>
                <tr className={u.active ? "" : "off-row"}>
                  <td>{u.label ?? <span className="muted">—</span>}</td>
                  <td>{who(u)}</td>
                  <td className="mono">{u.telegram_id}</td>
                  <td><span className={`role ${u.role}`}>{u.role === "admin" ? "Admin" : "Viewer"}</span></td>
                  <td>{u.active ? "Active" : "Deactivated"}</td>
                  <td className="muted">{when(u.last_login)}</td>
                  <td>
                    <button className={`btn ghost sm ${open === u.id ? "on" : ""}`} aria-expanded={open === u.id}
                      onClick={() => setOpen(open === u.id ? null : u.id)}>
                      {u.sessions} {u.sessions === 1 ? "device" : "devices"} {open === u.id ? "▴" : "▾"}
                    </button>
                  </td>
                  <td>
                    {u.role === "admin" ? (
                      <span className="muted small" title="Set by ADMIN_TELEGRAM_ID on the server">Managed by server</span>
                    ) : (
                      <div className="row-actions">
                        <button className="btn ghost sm" disabled={busy !== null} onClick={() => setActive(u, !u.active)}>
                          {u.active ? "Deactivate" : "Reactivate"}
                        </button>
                        <button className="btn ghost sm danger" disabled={busy !== null} onClick={() => remove(u)}>Delete</button>
                      </div>
                    )}
                  </td>
                </tr>
                {open === u.id && (
                  <tr className="devices-row">
                    <td colSpan={8}>
                      <UserDevices userId={u.id} name={u.label ?? u.username ?? u.telegram_id} onChange={load} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
              {users && users.length === 0 && (
                <tr><td colSpan={8} className="empty-cell">No users yet. Set ADMIN_TELEGRAM_ID on the server.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="muted small note">
          There is one admin: the Telegram ID in ADMIN_TELEGRAM_ID (server setting). Admins cannot be added here.
        </p>
      </section>
    </>
  );
}
