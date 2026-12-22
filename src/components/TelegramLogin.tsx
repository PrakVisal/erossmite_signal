"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Pending = { url: string; code: string; until: number };
type PollStatus = "pending" | "ok" | "rejected" | "expired" | "used" | "wait";

const POLL_MS = 2000;

/** Deep-link login: open the bot in Telegram, press Start, confirm; this page waits for the confirmation. */
export default function TelegramLogin() {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/login/start", { method: "POST", cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { url?: string; code?: string; expires_in?: number; error?: string } | null;
      if (!r.ok || !j?.url || !j.code) throw new Error(j?.error ?? "Could not start the login");
      setPending({ url: j.url, code: j.code, until: Date.now() + (j.expires_in ?? 300) * 1000 });
      window.open(j.url, "_blank", "noopener");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error, try again");
    }
    setBusy(false);
  }

  useEffect(() => {
    if (!pending) return;
    let alive = true;
    const tick = async () => {
      if (Date.now() > pending.until) {
        setPending(null);
        setError("The login request expired. Click the button to try again.");
        return;
      }
      try {
        const r = await fetch("/api/login/poll", { method: "POST", cache: "no-store" });
        const j = (await r.json().catch(() => null)) as { status?: PollStatus } | null;
        const st = j?.status;
        if (!alive) return;
        if (st === "ok") {
          router.replace("/");
          router.refresh();
          return;
        }
        if (st === "rejected" || st === "used" || st === "expired") {
          setPending(null);
          setError(st === "rejected"
            ? "Login was cancelled, or this account is not active yet. New here? Send the bot the email of your broker account and wait for an admin to approve it."
            : "The login request expired. Click the button to try again.");
          return;
        }
      } catch {
        /* network blip: keep waiting */
      }
      if (alive) timer.current = setTimeout(tick, POLL_MS);
    };
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      alive = false;
      clearTimeout(timer.current);
    };
  }, [pending, router]);

  if (!pending) {
    return (
      <>
        <button className="btn tg" onClick={start} disabled={busy}>
          {busy ? "Starting…" : "Log in with Telegram"}
        </button>
        {error && <div className="banner err">{error}</div>}
      </>
    );
  }

  return (
    <div className="tg-wait">
      <p>In Telegram, press <b>Start</b>, then <b>Confirm</b>. The code there must be:</p>
      <div className="tg-code mono">{pending.code}</div>
      <a className="btn tg" href={pending.url} target="_blank" rel="noopener noreferrer">Open Telegram</a>
      <p className="muted small">Waiting for confirmation… <button className="link" onClick={() => setPending(null)}>Cancel</button></p>
    </div>
  );
}
