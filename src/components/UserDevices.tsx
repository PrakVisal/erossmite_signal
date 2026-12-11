"use client";

import { useCallback, useEffect, useState } from "react";
import type { DeviceSession } from "@/lib/types";
import { goLogin } from "@/lib/session-client";

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

async function call(url: string, method = "GET"): Promise<unknown> {
  const r = await fetch(url, { method, cache: "no-store" });
  if (r.status === 401) {
    goLogin();
    throw new Error("Signed out");
  }
  const j = (await r.json().catch(() => null)) as { error?: string } | null;
  if (!r.ok) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

/** Logged-in devices of one user, with "Log out" per device and "Log out everywhere". Admin page only. */
export default function UserDevices({ userId, name, onChange, canRevoke }: {
  userId: string; name: string; onChange: () => void; canRevoke: boolean;
}) {
  const [list, setList] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/admin/users/${userId}/sessions`;

  const load = useCallback(async () => {
    try {
      const j = (await call(base)) as { sessions: DeviceSession[] };
      setList(j.sessions);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Can’t load devices");
    }
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  async function revoke(sessionId?: string) {
    const what = sessionId ? "this device" : `every device of ${name}`;
    if (!window.confirm(`Log out ${what}? They must log in with Telegram again.`)) return;
    setBusy(true);
    try {
      await call(sessionId ? `${base}?session=${sessionId}` : base, "DELETE");
      await load();
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    }
    setBusy(false);
  }

  return (
    <div className="devices">
      {error && <div className="banner err">{error}</div>}
      {!list ? (
        <p className="muted small">Loading devices…</p>
      ) : list.length === 0 ? (
        <p className="muted small">Not logged in on any device.</p>
      ) : (
        <>
          <ul className="device-list">
            {list.map((s) => (
              <li key={s.id}>
                <span><b>{s.device}</b></span>
                <span className="muted small">
                  logged in {when(s.created_at)} · last active {when(s.last_seen)} · ends by {when(s.expires_at)}
                </span>
                {canRevoke && <button className="btn ghost sm" disabled={busy} onClick={() => revoke(s.id)}>Log out</button>}
              </li>
            ))}
          </ul>
          {canRevoke && <button className="btn ghost sm danger" disabled={busy} onClick={() => revoke()}>Log out everywhere</button>}
        </>
      )}
    </div>
  );
}
