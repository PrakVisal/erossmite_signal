"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, IPriceLine, ISeriesApi, LineData, UTCTimestamp } from "lightweight-charts";
import { ema } from "@/lib/indicators";
import type { Candle, LiveQuote, Signal } from "@/lib/types";

const GREEN = "#2ebd85";
const RED = "#f6465d";
const GOLD = "#e8b84a";
const BLUE = "#5b9cf5";
const TF_SEC: Record<string, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400 };

const toBar = (c: Candle) => ({ time: c[0] as UTCTimestamp, open: c[1], high: c[2], low: c[3], close: c[4] });

function emaLine(candles: Candle[], n: number): LineData[] {
  const v = ema(candles.map((c) => c[4]), n);
  return candles.map((c, i) => ({ time: c[0] as UTCTimestamp, value: v[i] }));
}

/** Live forming bar on top of the (up to ~30 s old) snapshot: replaces the last bar or starts a new one. */
function mergeLive(candles: Candle[], bar: Candle | null): Candle[] {
  if (!bar || candles.length === 0) return candles;
  const last = candles[candles.length - 1];
  if (bar[0] === last[0]) return [...candles.slice(0, -1), bar];
  if (bar[0] > last[0]) return [...candles, bar];
  return candles;
}

function fmtClock(sec: number): string {
  const s = Math.floor(sec);
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return hh ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Candles + EMA lines + countdown to the next candle; the selected signal's Entry / SL / TP are drawn as price lines.
 *  `live` is pushed about once a second. */
export default function SignalChart({
  candles, signal, tf, live = null,
}: { candles: Candle[]; signal: Signal | null; tf: string; live?: LiveQuote | null }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candleSeries = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const emaA = useRef<ISeriesApi<"Line"> | null>(null);
  const emaB = useRef<ISeriesApi<"Line"> | null>(null);
  const priceLines = useRef<IPriceLine[]>([]);
  const loadedTf = useRef("");
  const lastTime = useRef(0); // newest bar time currently in the series
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const data = useMemo(() => mergeLive(candles, live?.bar ?? null), [candles, live?.bar]);

  // create the chart once
  useEffect(() => {
    let disposed = false;
    (async () => {
      const lw = await import("lightweight-charts");
      if (disposed || !box.current) return;
      const c = lw.createChart(box.current, {
        autoSize: true,
        layout: { background: { type: lw.ColorType.Solid, color: "transparent" }, textColor: "#8b95a1", fontSize: 12 },
        grid: { vertLines: { color: "#161c22" }, horzLines: { color: "#161c22" } },
        rightPriceScale: { borderColor: "#222a33" },
        timeScale: { borderColor: "#222a33", timeVisible: true, secondsVisible: false, rightOffset: 6 },
        crosshair: { mode: lw.CrosshairMode.Normal },
      });
      candleSeries.current = c.addCandlestickSeries({
        upColor: GREEN, downColor: RED, wickUpColor: GREEN, wickDownColor: RED, borderVisible: false,
      });
      emaA.current = c.addLineSeries({ color: GOLD, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      emaB.current = c.addLineSeries({ color: BLUE, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      chart.current = c;
      setReady(true);
    })();
    return () => {
      disposed = true;
      chart.current?.remove();
      chart.current = null;
      candleSeries.current = null;
      loadedTf.current = "";
      setReady(false);
    };
  }, []);

  // candles (snapshot + live bar) + EMA overlays
  useEffect(() => {
    const s = candleSeries.current;
    if (!ready || !s) return;
    if (data.length === 0) {
      s.setData([]);
      emaA.current?.setData([]);
      emaB.current?.setData([]);
      loadedTf.current = "";
      return;
    }
    if (loadedTf.current !== tf) {
      s.setData(data.map(toBar));
      loadedTf.current = tf;
    } else {
      for (const c of data) if (c[0] >= lastTime.current) s.update(toBar(c)); // tail only, keeps zoom
    }
    lastTime.current = data[data.length - 1][0];

    const periods = signal?.mode === "scalping" ? [9, 21] : [50];
    emaA.current?.setData(emaLine(data, periods[0]));
    emaB.current?.setData(periods[1] ? emaLine(data, periods[1]) : []);
  }, [ready, data, tf, signal?.mode]);

  // countdown clock (only while live)
  const isLive = live !== null;
  useEffect(() => {
    if (!isLive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isLive]);

  // Entry / SL / TP lines, marker and framing: only when the selection or timeframe changes
  const hasData = candles.length > 0;
  useEffect(() => {
    const s = candleSeries.current;
    const c = chart.current;
    if (!ready || !s || !c) return;

    priceLines.current.forEach((l) => s.removePriceLine(l));
    priceLines.current = [];
    s.setMarkers([]);

    if (signal) {
      const line = (price: number, color: string, title: string) =>
        s.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title });
      priceLines.current = [
        line(signal.entry, "#c9d1d9", "ENTRY"),
        line(signal.sl, RED, "SL"),
        line(signal.tp, GREEN, "TP"),
      ];
      if (candles.some((k) => k[0] === signal.bar_time)) {
        const buy = signal.side === "BUY";
        s.setMarkers([{
          time: signal.bar_time as UTCTimestamp,
          position: buy ? "belowBar" : "aboveBar",
          shape: buy ? "arrowUp" : "arrowDown",
          color: buy ? GREEN : RED,
          text: signal.side,
        }]);
      }
    }
    if (hasData) c.timeScale().setVisibleLogicalRange({ from: candles.length - 90, to: candles.length + 6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signal?.id, tf, hasData]);

  // time left in the current candle. Broker clock = local clock + broker's UTC offset
  // (rounded to half-hours, so an old tick in a quiet market doesn't skew it)
  let countdown: string | null = null;
  const tfSec = TF_SEC[tf];
  if (live?.time && tfSec && data.length) {
    const offset = Math.round((live.time - now / 1000) / 1800) * 1800;
    const left = data[data.length - 1][0] + tfSec - (now / 1000 + offset);
    if (left >= 0 && left <= tfSec) countdown = fmtClock(left);
  }

  return (
    <div className="chart-stage">
      <div ref={box} className="chart-box" />
      {countdown && (
        <div className="candle-timer mono" title={`Time left until the next ${tf} candle`}>
          {tf} · {countdown}
        </div>
      )}
    </div>
  );
}
