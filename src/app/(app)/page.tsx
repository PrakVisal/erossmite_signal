"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BotPill from "@/components/BotStatus";
import { CommunityCard } from "@/components/Community";
import { KillzoneCards, KillzoneNext, KillzonePill, useKillzones } from "@/components/Killzones";
import NewsCard from "@/components/NewsCard";
import MarketContext from "@/components/MarketContext";
import Pager from "@/components/Pager";
import SignalCard, { MODE_LABEL, sideLabel } from "@/components/SignalCard";
import SignalChart from "@/components/SignalChart";
import StatsBar from "@/components/StatsBar";
import Toggle from "@/components/Toggle";
import { useRole } from "@/components/RoleProvider";
import { useFullscreen } from "@/hooks/useFullscreen";
import { useLiveStream } from "@/hooks/useLiveStream";
import { usePoll } from "@/hooks/usePoll";
import { ageLabel, fmtPrice } from "@/lib/format";
import { buildSmc, edge, fillIdea, pickZones, type FillIdea } from "@/lib/smc";
import type { Layer, OverlayData } from "@/lib/smc-overlay";
import type { Candle, LiveQuote, Mode, Signal, Snapshot } from "@/lib/types";

type Filter = "all" | Mode;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "swing", label: "Swing" },
  { id: "scalping", label: "Scalping" },
];
const CHART_TFS = ["M1", "M5", "M15", "H1"];
const LAYERS: { id: Layer; label: string }[] = [
  { id: "ob", label: "Order Block" },
  { id: "fvg", label: "FVG" },
  { id: "bos", label: "BOS" },
  { id: "choch", label: "CHOCH / MSS" },
  { id: "sweep", label: "Liquidity Sweep" },
  { id: "pd", label: "Premium / Discount" },
];
const ALL_LAYERS: Record<Layer, boolean> = { ob: true, fvg: true, bos: true, choch: true, sweep: true, pd: true };
const PAGE_SIZE = 8; // signal cards per page: two rows of four on a desktop
const NONE = "__none__"; // selection closed by the user
const LIVE_STALE_SEC = 90; // the bot sends the live price every ~30 s; older than this = it stopped
const TF_SEC: Record<string, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400 };

/** Puts newer candles on top of the chart history: replaces a candle with the same time, appends a newer one. */
function mergeBars(list: Candle[], bars: Candle[]): Candle[] {
  if (!list.length) return list;
  const out = list.slice();
  for (const b of bars) {
    if (b[0] > out[out.length - 1][0]) out.push(b);
    else
      for (let i = out.length - 1; i >= 0 && out[i][0] >= b[0]; i--)
        if (out[i][0] === b[0]) {
          out[i] = b;
          break;
        }
  }
  return out.length > 600 ? out.slice(-600) : out;
}

function ideaText(idea: FillIdea | null, tf: string): string {
  if (!idea) return "No order now: no unused zone in the direction of the structure on the right side of 50%.";
  const { zone: z, dir, state } = idea;
  const buy = dir === 1;
  const box = `${buy ? "bullish" : "bearish"} ${z.label} ${fmtPrice(z.lo)} to ${fmtPrice(z.hi)}`;
  const close = `an ${tf} candle closes ${buy ? "above" : "below"} ${fmtPrice(edge(z))}`;
  const end = `Idea is void ${buy ? "below" : "above"} ${fmtPrice(buy ? z.lo : z.hi)}.`;
  if (state === "confirmed") return `${buy ? "BUY" : "SELL"} condition met: the last ${tf} candle closed back out of the ${box}. ${end}`;
  if (state === "inside") return `Price is testing the ${box}. ${buy ? "BUY" : "SELL"} only after ${close}. ${end}`;
  return `Wait for price to return to the ${box}, then ${buy ? "BUY" : "SELL"} only after ${close}. ${end}`;
}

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
  const [layers, setLayers] = useState(ALL_LAYERS);
  const isAdmin = useRole() === "admin";
  const [page, setPage] = useState(1);
  const [fresh, setFresh] = useState(0); // signals that arrived while an older page is open
  const [picked, setPicked] = useState<Signal | null>(null); // the picked signal, kept when its page is left
  const newest = useRef<Signal | null>(null);
  const feed = useRef<HTMLElement>(null);
  const chartCard = useRef<HTMLElement>(null);
  const fs = useFullscreen(chartCard);
  // ONE call every 15 s for bot status, live price + newest candles, zones and stats (Vercel bills per call)
  const snap = usePoll<Snapshot>(`/api/snapshot${filter === "all" ? "" : `?mode=${filter}`}`, 15000, { keep: true });
  const status = snap.data?.status ?? null;
  const stats = snap.data?.stats ?? null;
  // live price: the bot's stream (about every second) while it flows, else the snapshot's copy (every 15 s)
  const stream = useLiveStream();
  const streamFresh = stream !== null && Date.now() - stream.at < 10_000;
  const live = streamFresh ? stream.tick : snap.data?.live ?? null;

  useEffect(() => {
    try {
      setSound(localStorage.getItem("xs_sound") === "1");
      setShowZones(localStorage.getItem("xs_zones") !== "0");
      const off = (localStorage.getItem("xs_layers_off") ?? "").split(",");
      setLayers((all) => Object.fromEntries(Object.keys(all).map((k) => [k, !off.includes(k)])) as Record<Layer, boolean>);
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

  function toggleLayer(id: Layer) {
    const next = { ...layers, [id]: !layers[id] };
    setLayers(next);
    try {
      localStorage.setItem("xs_layers_off", LAYERS.filter((l) => !next[l.id]).map((l) => l.id).join(","));
    } catch {
      /* ignore */
    }
  }

  // One page of signals at a time, refreshed every 60 s, and at once when the snapshot's stats change
  // (a new signal or a close changes the counts), so new signals still show within ~15 s.
  const modeQ = filter === "all" ? "" : `&mode=${filter}`;
  const version = stats ? `${stats.pending}.${stats.open}.${stats.wins}.${stats.losses}.${stats.expired}` : "";
  const firstVersion = useRef("");
  if (version && !firstVersion.current) firstVersion.current = version;
  const versionQ = version && version !== firstVersion.current ? `&v=${version}` : "";
  const signals = usePoll<{ signals: Signal[]; total: number }>(
    `/api/signals?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}${modeQ}${versionQ}`,
    60000,
    { keep: true }, // keep the cards on screen while the next page loads (no flash)
  );

  const list = signals.data?.signals ?? [];
  const total = signals.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = total === 0 ? 0 : Math.min(total, (page - 1) * PAGE_SIZE + 1);
  // The chart keeps its signal while you page: a picked signal stays picked, and "auto" stays on the newest signal.
  if (page === 1 && !signals.loading && list[0]) newest.current = list[0];
  const selected =
    selId === NONE
      ? null
      : selId
      ? list.find((s) => s.id === selId) ?? (picked?.id === selId ? picked : null)
      : (page === 1 ? list[0] : newest.current) ?? null;
  const tf = tfPick ?? selected?.entry_tf ?? "M5";
  // Chart history: loaded once per timeframe (and again after a pause or when candles are missing). The newest
  // candles come with every snapshot and are merged on top, so the chart keeps moving without reloading history.
  const [candleReload, setCandleReload] = useState(0);
  const candles = usePoll<{ tf: string; candles: Candle[]; age_sec: number | null }>(
    `/api/candles?tf=${tf}${candleReload ? `&r=${candleReload}` : ""}`,
    0,
    { keep: true },
  );
  const recent = live?.bars?.[tf] ?? null;
  const recentKey = recent ? JSON.stringify(recent) : "";
  const [chartCandles, setChartCandles] = useState<Candle[]>([]);
  const chartRef = useRef<Candle[]>([]);
  chartRef.current = chartCandles;
  const gapAsked = useRef(0);
  useEffect(() => {
    const d = candles.data;
    setChartCandles(d && d.tf === tf ? mergeBars(d.candles, recent ?? []) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recent is merged by the effect below
  }, [candles.data, tf]);
  useEffect(() => {
    const prev = chartRef.current;
    if (!recent?.length || !prev.length) return;
    // candles missing between the history and the newest ones (e.g. after a long pause): reload the history once
    if (recent[0][0] > prev[prev.length - 1][0] + (TF_SEC[tf] ?? 300) && gapAsked.current !== recent[0][0]) {
      gapAsked.current = recent[0][0];
      setCandleReload((n) => n + 1);
      return;
    }
    setChartCandles(mergeBars(prev, recent));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the candle values
  }, [recentKey, tf]);
  // Smart-money map of the open timeframe, from its own closed candles (the last one is still forming).
  // Rebuilt when a candle closes; the forming candle only hides zones it has already used.
  const closedKey = chartCandles.length < 2 ? "" : `${tf}|${chartCandles.length}|${chartCandles[chartCandles.length - 2].join()}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the newest closed candle
  const smcMap = useMemo(() => (closedKey ? buildSmc(chartCandles.slice(0, -1)) : null), [closedKey]);
  const forming = chartCandles.length ? chartCandles[chartCandles.length - 1] : null;
  const smc = useMemo<OverlayData | null>(() => {
    if (!showZones || !smcMap || !forming) return null;
    const kinds = [...(layers.ob ? ["OB" as const] : []), ...(layers.fvg ? ["FVG" as const] : [])];
    return { map: smcMap, layers, zones: pickZones(smcMap, kinds, forming[4], forming[3], forming[2]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- forming is a new array on every merge
  }, [smcMap, layers, showZones, forming?.join()]);
  const idea = isAdmin && showZones && smcMap && forming ? fillIdea(smcMap, forming[4], forming[3], forming[2]) : null;
  const structure = smcMap?.breaks[smcMap.breaks.length - 1] ?? null;

  // sound alert when a new signal shows up
  // (a new signal = the total grew; this also works while an older page is open)
  const seen = useRef<{ filter: Filter | null; total: number }>({ filter: null, total: 0 });
  useEffect(() => {
    if (!signals.data || signals.loading) return;
    const now = signals.data.total;
    if (seen.current.filter !== filter) {
      seen.current = { filter, total: now };
      return;
    }
    const added = now - seen.current.total;
    seen.current.total = now;
    if (added > 0) {
      if (sound) beep();
      if (page > 1) setFresh((n) => n + added);
    }
  }, [signals.data, signals.loading, filter, sound, page]);

  // the last page can disappear (e.g. another mode has fewer signals): step back onto the last real page
  useEffect(() => {
    if (signals.data && !signals.loading && page > pages) setPage(pages);
  }, [signals.data, signals.loading, page, pages]);

  function goPage(next: number) {
    const to = Math.min(pages, Math.max(1, next));
    if (to === page) return;
    setPage(to);
    if (to === 1) setFresh(0);
    // the pager sits under the cards: bring the top of the list back into view
    const el = feed.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  }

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
    setPicked(list.find((s) => s.id === id) ?? null);
    setTfPick(null); // follow the signal's own timeframe
  }

  /** Hide the selected signal's Entry / SL / TP lines and details; the chart stays on its timeframe. */
  function closeSignal() {
    setTfPick(tf);
    setSelId(NONE);
  }

  const risk = selected ? Math.abs(selected.entry - selected.sl) : 0;
  const reward = selected ? Math.abs(selected.tp - selected.entry) : 0;
  const age = live?.age_sec ?? candles.data?.age_sec ?? null;
  // the stream sends every second, so age_sec grows as soon as the bot stops pushing
  const liveFresh = live !== null && live.age_sec < LIVE_STALE_SEC;
  const quote: LiveQuote | null = liveFresh
    ? { bar: recent?.[recent.length - 1] ?? null, time: live.time }
    : null;
  // big price: the live tick while it is fresh, else the last price the bot reported
  const price = (liveFresh ? live.bid : null) ?? status?.heartbeat?.bid ?? null;
  const kz = useKillzones();
  const chartNote = liveFresh
    ? streamFresh
      ? "Live · chart time is broker server time"
      : "Live · refreshes every 15 s · chart time is broker server time"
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
            <BotPill status={status} />
          </div>
          <KillzoneNext kz={kz} />
          <span className="muted">{chartNote}</span>
        </div>
      </section>

      <StatsBar stats={stats} />

      <KillzoneCards kz={kz} />

      {signals.error && (
        <div className="banner err">Can’t load signals: {signals.error}</div>
      )}

      <section className={`panel chart-card${fs.full ? " full" : ""}`} ref={chartCard}>
        <div className="panel-head">
          <h2>XAUUSD · {tf}</h2>
          <div className="chart-tools">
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
            <button
              className={`btn sm fs-btn${fs.full ? " on" : ""}`}
              onClick={fs.toggle}
              aria-pressed={fs.full}
              title={fs.full ? "Exit full screen (Esc)" : "Full screen"}
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {fs.full ? (
                  <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                ) : (
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                )}
              </svg>
              <span>{fs.full ? "Exit" : "Full screen"}</span>
            </button>
          </div>
        </div>

        <SignalChart
          candles={chartCandles}
          signal={selected}
          tf={tf}
          live={quote}
          smc={smc}
          idea={idea}
        />

        {/* chart overlays: kept apart from the timeframe control on purpose */}
        <div className="chart-legend">
          <label className="legend-switch">
            <Toggle on={showZones} onChange={toggleZones} label="Show smart-money levels on the chart" />
            <span>Smart-money levels</span>
          </label>
          {showZones && (
            <div className="chips" role="group" aria-label="Levels on the chart">
              {LAYERS.map((l) => (
                <button key={l.id} type="button" className={`chip${layers[l.id] ? " active" : ""}`}
                  aria-pressed={layers[l.id]} onClick={() => toggleLayer(l.id)}>
                  {layers[l.id] ? "✓ " : ""}{l.label}
                </button>
              ))}
            </div>
          )}
          {showZones && (
            <span className="muted small">
              {smcMap && forming
                ? [
                    `From ${tf} candles`,
                    structure && `${structure.dir === 1 ? "bullish" : "bearish"} structure (${structure.choch ? "CHOCH" : "BOS"})`,
                    smcMap.range && `price in ${forming[4] < smcMap.range.eq ? "discount" : "premium"}`,
                  ].filter(Boolean).join(" · ")
                : "Waiting for candles"}
              <i className="swatch bull" /> bullish <i className="swatch bear" /> bearish · display only
            </span>
          )}
        </div>

        {isAdmin && showZones && smcMap && (
          <div className="idea">
            <b>Order idea · {tf}</b> <span className="badge">admins only</span>
            <p>{ideaText(idea, tf)}</p>
            <p className="muted small">
              Not a signal. On past data this rule lost money after costs on M1 and M5, made nothing on M15, and had too few trades on H1 to tell.
            </p>
          </div>
        )}

        {selected && (
          <div className="detail">
            <div className="detail-title">
              <span className={`side ${selected.side.toLowerCase()}`}>
                {sideLabel(selected)}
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
                <label>{selected.status === "pending" ? "Entry (limit)" : "Entry"}</label>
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
            {selected.description && <p className="detail-why mono">{selected.description}</p>}
          </div>
        )}
      </section>

      <MarketContext data={snap.data?.context ?? null} stream={streamFresh ? stream.tick.context : undefined} />

      <NewsCard />

      <section className="feed" aria-label="Signals" ref={feed}>
        <div className="section-head">
          <div>
            <h2>Signals</h2>
            <span className="muted small" aria-live="polite">
              {total === 0 ? "0 signals" : `${first}–${first + list.length - 1} of ${total}`}
            </span>
            {fresh > 0 && page > 1 && (
              <button className="btn sm new-chip" onClick={() => goPage(1)}>
                ↑ {fresh} new {fresh === 1 ? "signal" : "signals"}
              </button>
            )}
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
                    setPage(1);
                    setFresh(0);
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

        {signals.data && !signals.loading && total === 0 && (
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
        <div className={`feed-list${signals.loading && signals.data ? " busy" : ""}`} aria-busy={signals.loading}>
          {list.map((s) => (
            <SignalCard
              key={s.id}
              s={s}
              active={selected?.id === s.id}
              onSelect={pickSignal}
            />
          ))}
        </div>
        <Pager page={page} pages={pages} onPage={goPage} label="Signal pages" />
      </section>

      <CommunityCard />
    </>
  );
}
