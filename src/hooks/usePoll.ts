"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isIdlePaused, neverPaused, subscribeActivity } from "@/hooks/activity";
import { goLogin, renewSession } from "@/lib/session-client";

const MIN_MS = 10_000; // nothing polls faster than this (Vercel bills per call)

/**
 * Fetches `url` now and then every `ms` (at least 10 s). `ms = 0` fetches once (and again after a pause).
 * - Hidden tab: no requests at all; one fetch when the tab is shown again.
 * - 10 minutes without input: stops (see hooks/activity.ts); one fetch on resume.
 * - Errors, HTTP 429 or 5xx: waits 2x, then 4x the interval; back to normal after a success.
 * - 401: renews the login token and retries once; if the session is over, the login page.
 * `keep`: when the url changes, keep showing the old data until the new answer arrives (`loading` is true meanwhile).
 */
export function usePoll<T>(url: string | null, ms: number, opts?: { keep?: boolean }) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const keep = opts?.keep ?? false;
  const paused = useSyncExternalStore(subscribeActivity, isIdlePaused, neverPaused);
  const lastUrl = useRef<string | null>(null);

  useEffect(() => {
    if (!url || paused) return;
    let alive = true;
    let busy = false;
    let fails = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const every = ms > 0 ? Math.max(ms, MIN_MS) : 0;

    const schedule = () => {
      if (!alive || !every || document.hidden) return;
      timer = setTimeout(tick, every * (fails === 0 ? 1 : fails === 1 ? 2 : 4));
    };

    const tick = async () => {
      timer = undefined;
      if (!alive || busy || document.hidden) return;
      busy = true;
      try {
        let r = await fetch(url, { cache: "no-store" });
        // 401 = the 10-minute login token ran out (e.g. after sleep): renew it once and retry
        if (r.status === 401 && (await renewSession())) r = await fetch(url, { cache: "no-store" });
        if (r.status === 401) {
          goLogin();
          return;
        }
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error ?? `HTTP ${r.status}`);
        fails = 0;
        if (alive) {
          setData(j as T);
          setError(null);
          setLoading(false);
        }
      } catch (e) {
        fails = Math.min(fails + 1, 2);
        if (alive) {
          setError(e instanceof Error ? e.message : "request failed");
          setLoading(false);
        }
      } finally {
        busy = false;
      }
      schedule();
    };

    // hidden: stop the timer; shown again: fetch once now, then keep the normal pace
    const onVisible = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
        timer = undefined;
      } else if (!timer) {
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    if (lastUrl.current !== url) {
      lastUrl.current = url;
      if (!keep) setData(null);
      setLoading(true);
    }
    void tick();
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [url, ms, keep, paused]);

  return { data, error, loading, paused };
}
