"use client";

// Keeps the 10-minute login token fresh (see ACCESS_TTL in lib/auth.ts) and handles an expired one.

let inflight: Promise<boolean> | null = null;
let lastOk = 0;

/** Renews the login token. One request at a time for the whole page. False = the session is over. */
export function renewSession(): Promise<boolean> {
  if (!inflight) {
    inflight = fetch("/api/login/refresh", { method: "POST", cache: "no-store" })
      .then((r) => {
        if (r.ok) lastOk = Date.now();
        return r.ok;
      })
      .catch(() => false)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export const msSinceRenew = (): number => Date.now() - lastOk;

/** Renews and reloads this page, or shows the login page when the session is over. */
export function goLogin(): void {
  window.location.href = `/api/login/refresh?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}
