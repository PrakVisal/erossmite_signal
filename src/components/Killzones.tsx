"use client";

import { useEffect, useState } from "react";
import { fmtDuration, killzoneState, KILLZONES, type KillzoneState } from "@/lib/killzones";

/** Killzone state from the viewer's clock; null until mounted (the server does not know the viewer's time zone). */
export function useKillzones(): { now: number; state: KillzoneState } | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, []);
  return now === null ? null : { now, state: killzoneState(now) };
}

type Kz = ReturnType<typeof useKillzones>;

const hm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Pill for the price row: the running killzone and the time left. */
export function KillzonePill({ kz }: { kz: Kz }) {
  if (!kz) return null;
  const { current } = kz.state;
  if (!current) return <span className="pill kz-pill" role="status"><i />No killzone</span>;
  return (
    <span className={`pill kz-pill on kz-${current.zone.id}`} role="status">
      <i />
      {current.zone.name} killzone
      <small className="mono">{fmtDuration(current.end - kz.now)} left</small>
    </span>
  );
}

/** One line under the pill: what comes next. */
export function KillzoneNext({ kz }: { kz: Kz }) {
  const next = kz?.state.next;
  if (!kz || !next) return null;
  return (
    <span className="muted">
      Next: {next.zone.name} at {hm(next.start)} · in {fmtDuration(next.start - kz.now)}
    </span>
  );
}

/** One card per killzone: hours in the viewer's time zone, status, countdown and progress. */
export function KillzoneCards({ kz }: { kz: Kz }) {
  return (
    <section className="kz-grid" aria-label="Killzones, shown in your local time">
      {KILLZONES.map((zone) => {
        const w = kz?.state.upcoming.find((u) => u.zone.id === zone.id);
        const on = !!kz && !!w && w.start <= kz.now;
        const isNext = !!w && kz?.state.next === w;
        const progress = on && w && kz ? Math.min(100, ((kz.now - w.start) / (w.end - w.start)) * 100) : 0;
        return (
          <div key={zone.id} className={`kz-card kz-${zone.id}${on ? " on" : ""}`}>
            <div className="kz-top">
              <span className="kz-name"><i />{zone.name}</span>
              <span className="kz-status">{on ? "Active" : isNext ? "Next" : "Later"}</span>
            </div>
            <div className="kz-time mono">{w ? `${hm(w.start)} – ${hm(w.end)}` : "–"}</div>
            <div className="kz-count mono">
              {!kz || !w ? "–" : on ? `${fmtDuration(w.end - kz.now)} left` : `in ${fmtDuration(w.start - kz.now)}`}
            </div>
            <div className="kz-bar" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
          </div>
        );
      })}
    </section>
  );
}
