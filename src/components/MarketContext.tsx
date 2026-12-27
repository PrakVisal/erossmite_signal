"use client";

import { useEffect, useRef, useState } from "react";
import { TV_EXTRA, contextItems } from "@/lib/context";
import type { ContextItem, MarketContextData } from "@/lib/types";

const TV_BASE = "https://s3.tradingview.com/external-embedding/";

/** Puts ONE TradingView widget into `host` (script + its JSON settings as text, no innerHTML). Replaces what was there. */
function mountWidget(host: HTMLElement, file: string, config: Record<string, unknown>) {
  const box = document.createElement("div");
  box.className = "tradingview-widget-container";
  const slot = document.createElement("div");
  slot.className = "tradingview-widget-container__widget";
  const script = document.createElement("script");
  script.src = TV_BASE + file;
  script.async = true;
  script.textContent = JSON.stringify(config);
  box.append(slot, script);
  host.replaceChildren(box);
}

function fmt(n: number, digits: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function Spark({ line }: { line: number[] }) {
  const lo = Math.min(...line);
  const span = Math.max(...line) - lo || 1;
  const pts = line.map((v, i) => `${((i / (line.length - 1)) * 100).toFixed(1)},${(26 - ((v - lo) / span) * 24).toFixed(1)}`);
  return (
    <svg className="ctx-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(" ")} />
    </svg>
  );
}

function Card({ it, line, onOpen }: { it: ContextItem; line?: number[]; onOpen: (it: ContextItem) => void }) {
  const pct = it.bid && it.prev ? ((it.bid - it.prev) / it.prev) * 100 : null;
  const dir = pct === null || Math.abs(pct) < 0.005 ? "flat" : pct > 0 ? "pos" : "neg";
  const pctText = pct === null ? "–" : `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toFixed(2)}%`;
  const closed = it.state === "closed";
  const body = (
    <>
      <span className="ctx-label">{it.label}</span>
      <span className="ctx-price mono">{it.bid === null ? "–" : fmt(it.bid, it.digits)}</span>
      <span className={`ctx-pct mono ${dir}`}>{pctText} <small>today</small></span>
      {line && line.length > 1 ? <Spark line={line} /> : <span className="ctx-spark" />}
      {closed && <span className="ctx-closed">Market closed</span>}
    </>
  );
  const cls = `ctx-card ${dir}${closed ? " closed" : ""}`;
  const label = `${it.label} ${it.bid === null ? "no price" : fmt(it.bid, it.digits)}, ${pctText} today${closed ? ", market closed" : ""}`;
  return it.tv ? (
    <button type="button" className={cls} onClick={() => onOpen(it)} aria-label={`${label}. Open chart`}>
      {body}
    </button>
  ) : (
    <div className={cls} role="group" aria-label={label}>
      {body}
    </div>
  );
}

/**
 * Other markets next to gold: broker prices from the bot (snapshot every 15 s, stream every 15 s while it flows),
 * plus TradingView only when needed: DXY / 10Y / oil when the section is in view, a chart on tap, the calendar on open.
 * Display only, never a signal.
 */
export default function MarketContext({ data, stream }: { data: MarketContextData | null; stream?: unknown }) {
  // stream prices win while they are fresh (the caller passes them only then); lines always come from the snapshot
  const fromStream = stream === undefined ? null : contextItems(stream);
  const items = (fromStream?.length ? fromStream : data?.items ?? []).filter((i) => i.state !== "bad");
  const lines = data?.lines ?? {};

  const section = useRef<HTMLElement>(null);
  const tape = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const chart = useRef<HTMLDivElement>(null);
  const calendar = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<ContextItem | null>(null);

  // DXY / 10Y / oil: ONE widget, loaded the first time the section is on screen in a visible tab
  useEffect(() => {
    const el = section.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let seen = false;
    const load = () => {
      if (!seen || document.hidden || !tape.current) return;
      cleanup();
      // market overview without its chart: a plain list, so all three fit on a phone (the tickers row shows one)
      mountWidget(tape.current, "embed-widget-market-overview.js", {
        tabs: [{ title: "Dollar, yields, oil", symbols: TV_EXTRA }],
        showChart: false,
        colorTheme: "dark",
        isTransparent: true,
        showSymbolLogo: false,
        showFloatingTooltip: false,
        width: "100%",
        height: 200,
        locale: "en",
      });
    };
    const io = new IntersectionObserver((e) => {
      seen = e.some((x) => x.isIntersecting);
      load();
    });
    const cleanup = () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", load);
    };
    io.observe(el);
    document.addEventListener("visibilitychange", load);
    return cleanup;
  }, []);

  // ONE chart at a time: added when the dialog opens, removed when it closes
  useEffect(() => {
    const d = dialog.current;
    const host = chart.current;
    if (!d || !host) return;
    if (!open?.tv) {
      host.replaceChildren();
      if (d.open) d.close();
      return;
    }
    if (!d.open) d.showModal();
    mountWidget(host, "embed-widget-advanced-chart.js", {
      symbol: open.tv,
      interval: "15",
      timezone: "Asia/Bangkok",
      theme: "dark",
      style: "1",
      locale: "en",
      autosize: true,
      allow_symbol_change: false,
      hide_side_toolbar: true,
      save_image: false,
      support_host: "https://www.tradingview.com",
    });
    return () => host.replaceChildren();
  }, [open]);

  function toggleCalendar(e: React.SyntheticEvent<HTMLDetailsElement>) {
    const host = calendar.current;
    if (!host) return;
    if (!e.currentTarget.open) return host.replaceChildren();
    mountWidget(host, "embed-widget-events.js", {
      colorTheme: "dark",
      isTransparent: true,
      width: "100%",
      height: 420,
      locale: "en",
      importanceFilter: "1",
      countryFilter: "us",
    });
  }

  return (
    <section className="panel ctx" aria-labelledby="ctx-title" ref={section}>
      <div className="panel-head">
        <h2 id="ctx-title">Market context</h2>
        <span className="muted small">Broker prices · % since yesterday’s close</span>
      </div>

      {items.length > 0 ? (
        <div className="ctx-grid">
          {items.map((it) => (
            <Card key={it.label} it={it} line={lines[it.label]} onOpen={setOpen} />
          ))}
        </div>
      ) : (
        <p className="muted">{data ? "No broker prices right now." : "Broker prices are not available right now."}</p>
      )}

      <div className="ctx-tape" ref={tape} role="group" aria-label="US Dollar Index, US 10-year yield and oil, from TradingView" />

      <details className="ctx-events" onToggle={toggleCalendar}>
        <summary>Today’s events <span className="muted small">USD · high impact</span></summary>
        <div className="ctx-calendar" ref={calendar} />
      </details>

      <p className="muted small ctx-note">Market context, not a trading signal. Relationships between markets change.</p>

      <dialog ref={dialog} className="ctx-dialog" aria-label={open ? `${open.label} chart` : "Chart"} onClose={() => setOpen(null)}>
        <div className="ctx-dialog-head">
          <b>{open?.label}</b>
          <button type="button" className="btn sm" onClick={() => setOpen(null)} autoFocus>
            ✕ Close
          </button>
        </div>
        <div className="ctx-chart" ref={chart} />
      </dialog>
    </section>
  );
}
