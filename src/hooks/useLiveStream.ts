"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isIdlePaused, neverPaused, subscribeActivity } from "@/hooks/activity";
import { renewSession } from "@/lib/session-client";
import type { LiveTick } from "@/lib/types";

const ENABLED = !!process.env.NEXT_PUBLIC_LIVE_URL; // set at build time; off = the dashboard uses the snapshot only
const RETRY_MS = [5_000, 15_000, 60_000]; // after failures; never a tight loop

export interface StreamTick {
  tick: LiveTick;
  at: number; // when it arrived (Date.now())
}

/**
 * Live price about once a second, straight from the bot on the VPS (no Vercel calls except the 5-minute token).
 * Closed while the tab is hidden or idle. Null when the stream is off or not reachable: use the snapshot then.
 */
export function useLiveStream(): StreamTick | null {
  const [last, setLast] = useState<StreamTick | null>(null);
  const paused = useSyncExternalStore(subscribeActivity, isIdlePaused, neverPaused);

  useEffect(() => {
    if (!ENABLED || paused) return;
    let alive = true;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fails = 0;

    const stop = () => {
      es?.close();
      es = null;
      if (timer) clearTimeout(timer);
      timer = undefined;
    };
    const later = () => {
      stop();
      if (!alive) return;
      timer = setTimeout(open, RETRY_MS[Math.min(fails, RETRY_MS.length - 1)]);
      fails++;
    };

    async function open() {
      stop();
      if (!alive || document.hidden) return;
      let r: Response;
      try {
        r = await fetch("/api/live-token", { method: "POST", cache: "no-store" });
        if (r.status === 401 && (await renewSession())) r = await fetch("/api/live-token", { method: "POST", cache: "no-store" });
      } catch {
        return later();
      }
      if (r.status === 404) return; // stream not set up on the server: stay on the snapshot
      const j = (await r.json().catch(() => null)) as { url?: string; expires_in?: number } | null;
      if (!alive || !r.ok || !j?.url) return later();
      es = new EventSource(j.url);
      es.onmessage = (e) => {
        try {
          const tick = JSON.parse(e.data) as LiveTick;
          fails = 0;
          setLast({ tick: { ...tick, age_sec: 0 }, at: Date.now() });
        } catch {
          /* ignore a malformed frame */
        }
      };
      // the bot ends the stream when the token runs out; any error = fetch a new token (with back-off)
      es.onerror = () => later();
      // and a new token shortly before this one runs out, so the price never pauses
      timer = setTimeout(open, Math.max(30, (j.expires_in ?? 300) - 30) * 1000);
    }

    const onVisible = () => (document.hidden ? stop() : void open());
    document.addEventListener("visibilitychange", onVisible);
    void open();
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [paused]);

  return last;
}
