"use client";

import { useEffect, useRef, useState } from "react";
import BotPill from "@/components/BotStatus";
import { CommunityCard } from "@/components/Community";
import { KillzoneCards, KillzoneNext, KillzonePill, useKillzones } from "@/components/Killzones";
import SignalCard, { MODE_LABEL } from "@/components/SignalCard";
import SignalChart from "@/components/SignalChart";
import StatsBar from "@/components/StatsBar";
import Toggle from "@/components/Toggle";
import { useLive } from "@/hooks/useLive";
import { usePoll } from "@/hooks/usePoll";
import { ageLabel, fmtPrice } from "@/lib/format";
import type { Candle, ChartZones, LiveQuote, Mode, Signal, Stats, StatusResponse } from "@/lib/types";

type Filter = "all" | Mode;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "swing", label: "Swing" },
  { id: "scalping", label: "Scalping" },
];
const CHART_TFS = ["M1", "M5", "M15", "H1"];
const NONE = "__none__"; // selection closed by the user
const LIVE_STALE_SEC = 10; // older than this = the bot stopped pushing live prices

function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    /* sound is optional */
  }
}

export default function Dashboard() {
  const [filter, setFilter] = useState<Filter>("all");
  // null = auto (newest signal), NONE = closed by the user (no lines on the chart), else a signal id
  const [selId, setSelId] = useState<string | null>(null);
  const [tfPick, setTfPick] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const live = useLive();
  const status = usePoll<StatusResponse>("/api/status", 5000); // bot status pill + fallback price

  useEffect(() => {
    try {
      setSound(localStorage.getItem("xs_sound") === "1");
      setShowZones(localStorage.getItem("xs_zones") !== "0");
    } catch {
      /* storage unavailable */
    }
  }, []);

  function toggleZones(next: boolean) {
    setShowZones(next);
    try {
      localStorage.setItem("xs_zones", next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  const modeQ = filter === "all" ? "" : `&mode=${filter}`;
  const signals = usePoll<{ signals: Signal[] }>(
    `/api/signals?limit=40${modeQ}`,
    5000,
  );
  const stats = usePoll<Stats>(
    `/api/stats${filter === "all" ? "" : `?mode=${filter}`}`,
    15000,
  );

  const list = signals.data?.signals ?? [];
  const selected = selId === NONE ? null : list.find((s) => s.id === selId) ?? list[0] ?? null;
  const tf = tfPick ?? selected?.entry_tf ?? "M5";
  const candles = usePoll<{ candles: Candle[]; age_sec: number | null; zones: ChartZones | null }>(
    `/api/candles?tf=${tf}`,
    10000,
  );
  // active OB / FVG zones of the mode in view (selected signal, else the mode tab, else swing)
  const zoneMode: Mode = selected?.mode ?? (filter === "all" ? "swing" : filter);
  const chartZones = showZones ? candles.data?.zones?.[zoneMode] ?? [] : [];

  // sound alert when a new signal shows up
  const seen = useRef<{ filter: Filter | null; id: string | null }>({
    filter: null,
    id: null,
  });
  useEffect(() => {
    if (!signals.data) return;
    const top = signals.data.signals[0] ?? null;
    if (seen.current.filter !== filter) {
      seen.current = { filter, id: top?.id ?? null };
      return;
    }
    if (top && top.id !== seen.current.id) {
      seen.current.id = top.id;
      if (sound) beep();
    }
  }, [signals.data, filter, sound]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem("xs_sound", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) beep();
  }

  function pickSignal(id: string) {
    if (id === selected?.id) return closeSignal(); // click the open card again = close it
    setSelId(id);
    setTfPick(null); // follow the signal's own timeframe
  }

  /** Hide the selected signal's Entry / SL / TP lines and details; the chart stays on its timeframe. */
  function closeSignal() {
    setTfPick(tf);
    setSelId(NONE);
  }

  const risk = selected ? Math.abs(selected.entry - selected.sl) : 0;
  const reward = selected ? Math.abs(selected.tp - selected.entry) : 0;
  const age = candles.data?.age_sec ?? null;
  // the stream sends every second, so age_sec grows as soon as the bot stops pushing
  const liveFresh = live !== null && live.age_sec < LIVE_STALE_SEC;
  const quote: LiveQuote | null = liveFresh
    ? { bar: live.bars[tf] ?? null, time: live.time }
    : null;
  // big price: the live tick while it is fresh, else the last price the bot reported
  const price = (liveFresh ? live.bid : null) ?? status.data?.heartbeat?.bid ?? null;
  const kz = useKillzones();
  const chartNote = liveFresh
    ? "Live · chart time is broker server time"
    : age === null
    ? candles.data
      ? "No candles yet. Start the Python bot."
      : "Loading…"
    : `Updated ${ageLabel(age)} ago · chart time is broker server time`;

  return (
    <>
      <section className="price-row" aria-label="Live price and bot status">
        <div>
          <div className="sym">XAUUSD · GOLD</div>
          <div className="big-price" title="Last price reported by the bot">
            {price === null ? "–" : fmtPrice(price)}
          </div>
        </div>
        <div className="price-side">
          <div className="pill-row">
            <KillzonePill kz={kz} />
            <BotPill status={status.data} />
          </div>
          <KillzoneNext kz={kz} />
          <span className="muted">{chartNote}</span>
        </div>
      </section>

      <StatsBar stats={stats.data} />

      <KillzoneCards kz={kz} />

      {signals.error && (
        <div className="banner err">Can’t load signals: {signals.error}</div>
      )}

      <section className="panel chart-card">
        <div className="panel-head">
          <h2>XAUUSD · {tf}</h2>
          <div className="tabs" role="group" aria-label="Chart timeframe">
            {CHART_TFS.map((t) => (
              <button
                key={t}
                className={`tab ${tf === t ? "active" : ""}`}
                aria-pressed={tf === t}
                onClick={() => setTfPick(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <SignalChart
          candles={candles.data?.candles ?? []}
          signal={selected}
          tf={tf}
          live={quote}
          zones={chartZones}
        />

        {/* chart overlays: kept apart from the timeframe control on purpose */}
        <div className="chart-legend">
          <label className="legend-switch">
            <Toggle on={showZones} onChange={toggleZones} label="Show Order Block / FVG zones" />
            <span>OB / FVG zones</span>
          </label>
          {showZones && (
            <span className="muted small">
              {candles.data?.zones
                ? `${chartZones.length} active · ${MODE_LABEL[zoneMode]} rules`
                : "waiting for the bot"}
              <i className="swatch bull" /> bullish <i className="swatch bear" /> bearish · display only
            </span>
          )}
        </div>

        {selected && (
          <div className="detail">
            <div className="detail-title">
              <span className={`side ${selected.side.toLowerCase()}`}>
                {selected.side}
              </span>
              <span className={`badge ${selected.mode}`}>
                {MODE_LABEL[selected.mode]}
              </span>
              <span className="muted small">
                {selected.entry_tf} entry · {selected.trend_tf} trend
              </span>
              <button className="btn sm detail-close" onClick={closeSignal}
                aria-label="Close signal: hide Entry, SL and TP on the chart">
                ✕ Close
              </button>
            </div>
            <div className="detail-grid mono">
              <div>
                <label>Entry</label>
                <b>{fmtPrice(selected.entry)}</b>
              </div>
              <div>
                <label>Stop loss</label>
                <b className="neg">{fmtPrice(selected.sl)}</b>
              </div>
              <div>
                <label>Take profit</label>
                <b className="pos">{fmtPrice(selected.tp)}</b>
              </div>
              <div>
                <label>Risk / Reward</label>
                <b>
                  ${risk.toFixed(2)} / ${reward.toFixed(2)}
                </b>
              </div>
              <div>
                <label>RSI / ATR</label>
                <b>
                  {selected.rsi ?? "–"} / {selected.atr ?? "–"}
                </b>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="feed" aria-label="Signals">
        <div className="section-head">
          <div>
            <h2>Signals</h2>
            <span className="muted small">{list.length} shown</span>
          </div>
          <div className="section-tools">
            <div className="tabs" role="group" aria-label="Signal mode">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  aria-pressed={filter === f.id}
                  className={`tab ${filter === f.id ? "active" : ""}`}
                  onClick={() => {
                    setFilter(f.id);
                    setSelId(null);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              className={`btn sm ${sound ? "on" : ""}`}
              onClick={toggleSound}
              aria-pressed={sound}
            >
              {sound ? "🔔 Sound on" : "🔕 Sound off"}
            </button>
          </div>
        </div>

        {signals.data && list.length === 0 && (
          <div className="panel empty">
            <b>Waiting for the first signal</b>
            <p>
              The bot checks every closed candle during the London + New York
              session. Signals appear here the moment a rule fires.
            </p>
          </div>
        )}
        {!signals.data && !signals.error && (
          <div className="panel empty">
            <p>Loading…</p>
          </div>
        )}
        <div className="feed-list">
          {list.map((s) => (
            <SignalCard
              key={s.id}
              s={s}
              active={selected?.id === s.id}
              onSelect={pickSignal}
            />
          ))}
        </div>
      </section>

      <CommunityCard />
    </>
  );
}
