"use client";

// Page-wide "is anyone here?" state. After IDLE_MS without mouse, key, touch or scroll input every poll stops
// (Vercel bills per call); the next input, or the "resume" button, starts them again.

const IDLE_MS = 10 * 60_000;
const CHECK_MS = 30_000;
const EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel", "scroll"] as const;

let last = Date.now();
let paused = false;
let installed = false;
const subs = new Set<() => void>();

const emit = () => subs.forEach((f) => f());

/** Any input counts as activity and ends a pause. */
export function markActive(): void {
  last = Date.now();
  if (paused) {
    paused = false;
    emit();
  }
}

function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  for (const e of EVENTS) window.addEventListener(e, markActive, { passive: true, capture: true });
  setInterval(() => {
    if (!paused && Date.now() - last > IDLE_MS) {
      paused = true;
      emit();
    }
  }, CHECK_MS);
}

export function subscribeActivity(f: () => void): () => void {
  install();
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export const isIdlePaused = (): boolean => paused;
export const neverPaused = (): boolean => false; // server render
