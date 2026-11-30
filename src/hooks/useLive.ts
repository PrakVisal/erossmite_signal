"use client";

import { useEffect, useState } from "react";
import type { LiveTick } from "@/lib/types";

/** Subscribes to /api/live (SSE). Disconnects while the tab is hidden; sends you to /login on 401. */
export function useLive() {
  const [live, setLive] = useState<LiveTick | null>(null);

  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const close = () => {
      es?.close();
      es = null;
      if (retry) clearTimeout(retry);
    };

    const open = () => {
      close();
      if (!alive || document.hidden) return;
      es = new EventSource("/api/live");
      es.onmessage = (e) => {
        try {
          setLive(JSON.parse(e.data) as LiveTick);
        } catch {
          /* ignore a malformed frame */
        }
      };
      es.onerror = () => {
        // A normal end of stream reconnects by itself; a non-200 answer closes it for good.
        if (es?.readyState !== EventSource.CLOSED) return;
        fetch("/api/status", { cache: "no-store" })
          .then((r) => {
            if (r.status === 401) window.location.href = "/login";
          })
          .catch(() => {});
        retry = setTimeout(open, 5000);
      };
    };

    const onVis = () => (document.hidden ? close() : open());
    document.addEventListener("visibilitychange", onVis);
    open();
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      close();
    };
  }, []);

  return live;
}
