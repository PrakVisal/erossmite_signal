"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type TgUser = Record<string, string | number>;

declare global {
  interface Window {
    onTelegramAuth?: (user: TgUser) => void;
  }
}

const WIDGET_SRC = "https://telegram.org/js/telegram-widget.js?22";

/** Telegram Login Widget. Telegram calls window.onTelegramAuth with the signed data; the server verifies it. */
export default function TelegramLogin({ botName }: { botName: string }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    window.onTelegramAuth = async (user: TgUser) => {
      setBusy(true);
      setError(null);
      try {
        const r = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(user),
        });
        if (r.ok) {
          router.replace("/");
          router.refresh();
          return;
        }
        const j = await r.json().catch(() => null);
        setError(j?.error ?? "Login failed");
      } catch {
        setError("Network error, try again");
      }
      setBusy(false);
    };

    const el = box.current;
    if (el && !el.hasChildNodes()) {
      const s = document.createElement("script");
      s.async = true;
      s.src = WIDGET_SRC;
      s.setAttribute("data-telegram-login", botName);
      s.setAttribute("data-size", "large");
      s.setAttribute("data-radius", "9");
      s.setAttribute("data-userpic", "false");
      s.setAttribute("data-onauth", "onTelegramAuth(user)");
      s.onerror = () => setError("Could not load the Telegram login button. Check your connection.");
      el.appendChild(s);
    }
    return () => {
      delete window.onTelegramAuth;
    };
  }, [botName, router]);

  return (
    <>
      <div ref={box} className="tg-login" aria-busy={busy} />
      {busy && <p className="muted small">Checking…</p>}
      {error && <div className="banner err">{error}</div>}
    </>
  );
}
