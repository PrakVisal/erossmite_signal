"use client";

import { useEffect } from "react";
import { isIdlePaused, subscribeActivity } from "@/hooks/activity";
import { msSinceRenew, renewSession } from "@/lib/session-client";

const RENEW_EVERY_MS = 5 * 60_000; // the token lives 10 min: renew at half-life while the page is in use

/** Renews the login token every 5 minutes while the tab is visible and someone is using it. Renders nothing. */
export default function SessionKeeper() {
  useEffect(() => {
    const check = () => {
      if (document.hidden || isIdlePaused() || msSinceRenew() < RENEW_EVERY_MS) return;
      void renewSession();
    };
    check();
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    const unsub = subscribeActivity(check); // also right after an idle pause ends
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      unsub();
    };
  }, []);
  return null;
}
