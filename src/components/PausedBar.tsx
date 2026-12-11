"use client";

import { useSyncExternalStore } from "react";
import { isIdlePaused, markActive, neverPaused, subscribeActivity } from "@/hooks/activity";

/** Shown after 10 minutes without input, while every auto-refresh is stopped. Any tap or key resumes. */
export default function PausedBar() {
  const paused = useSyncExternalStore(subscribeActivity, isIdlePaused, neverPaused);
  if (!paused) return null;
  return (
    <div className="paused-bar" role="status">
      <span>Updates paused after 10 minutes without activity.</span>
      <button className="btn sm primary" onClick={markActive}>
        Tap to resume
      </button>
    </div>
  );
}
