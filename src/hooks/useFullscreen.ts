"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

/**
 * Full screen for one element. Uses the browser's real full screen where it exists (desktop, Android);
 * elsewhere (iPhone Safari) the element just fills the page. Either way the caller styles it with a class
 * while `full` is true. Esc or the browser's own exit turns it off.
 */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);

  // follow the browser: Esc, F11-style exits and the back gesture all end native full screen
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // while full: Esc closes the fallback mode too, and the page behind does not scroll
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [full]);

  const toggle = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      setFull(false);
      return;
    }
    setFull(true);
    // not supported or refused: the CSS mode alone still fills the page
    if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
  }, [ref, full]);

  return { full, toggle };
}
