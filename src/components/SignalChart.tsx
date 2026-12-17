"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, IPriceLine, ISeriesApi, LineData, UTCTimestamp } from "lightweight-charts";
import { ema } from "@/lib/indicators";
import type { Candle, ChartZone, LiveQuote, Signal } from "@/lib/types";

/** Chart colours come from the design tokens in globals.css (:root), so the palette lives in one place. */
function readTheme() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#0A0D16"), text: v("--text", "#E9ECF6"), axis: v("--axis", "#8890A8"), grid: v("--grid", "#141A2B"),
    buy: v("--buy", "#4ADE80"), sell: v("--sell", "#FB7185"), accent: v("--accent", "#8EA2FF"),
    emaFast: v("--ema-fast", "#FCD34D"), emaSlow: v("--ema-slow", "#8EA2FF"),
    zoneSelFill: v("--zone-sel-fill", "rgba(142,162,255,.16)"),
    bullFill: v("--zone-bull-fill", "rgba(74,222,128,.14)"), bearFill: v("--zone-bear-fill", "rgba(251,113,133,.14)"),
    bullLine: v("--zone-bull-line", "rgba(74,222,128,.55)"), bearLine: v("--zone-bear-line", "rgba(251,113,133,.55)"),
    mono: v("--font-mono", "") ? `${v("--font-mono", "")}, ui-monospace, monospace` : "ui-monospace, monospace",
  };
}
type Theme = ReturnType<typeof readTheme>;
const NO_ZONES: ChartZone[] = [];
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
  candles, signal, tf, live = null, zones = NO_ZONES,
}: { candles: Candle[]; signal: Signal | null; tf: string; live?: LiveQuote | null; zones?: ChartZone[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const candleSeries = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const emaA = useRef<ISeriesApi<"Line"> | null>(null);
  const emaB = useRef<ISeriesApi<"Line"> | null>(null);
  const zoneBand = useRef<ISeriesApi<"Baseline"> | null>(null); // OB / FVG zone of the selected signal
  const zoneLabel = useRef<IPriceLine | null>(null);
  const liveZones = useRef<{ series: ISeriesApi<"Baseline">; zone: ChartZone }[]>([]); // active OB / FVG bands
  const priceLines = useRef<IPriceLine[]>([]);
  const loadedTf = useRef("");
  const lastTime = useRef(0); // newest bar time currently in the series
  const theme = useRef<Theme | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const data = useMemo(() => mergeLive(candles, live?.bar ?? null), [candles, live?.bar]);

  // create the chart once
  useEffect(() => {
    let disposed = false;
    (async () => {
      const lw = await import("lightweight-charts");
      if (disposed || !box.current) return;
      const T = (theme.current = readTheme());
      const cross = { color: "rgba(163, 171, 194, .35)", labelBackgroundColor: "#1B2236" };
      const c = lw.createChart(box.current, {
        autoSize: true,
        // transparent over the plot background (.chart-stage); axis text 11px DM Mono
        layout: { background: { type: lw.ColorType.Solid, color: "transparent" }, textColor: T.axis, fontSize: 11, fontFamily: T.mono },
        grid: { vertLines: { color: T.grid }, horzLines: { color: T.grid } },
        rightPriceScale: { borderColor: T.grid },
        timeScale: { borderColor: T.grid, timeVisible: true, secondsVisible: false, rightOffset: 6 },
        crosshair: { mode: lw.CrosshairMode.Normal, vertLine: cross, horzLine: cross },
      });
      candleSeries.current = c.addCandlestickSeries({
        upColor: T.buy, downColor: T.sell, wickUpColor: T.buy, wickDownColor: T.sell,
        borderUpColor: T.buy, borderDownColor: T.sell,
      });
      // lightweight-charts line widths are whole pixels (1-4): 2 is the closest to the 1.6px in the design
      emaA.current = c.addLineSeries({ color: T.emaFast, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      emaB.current = c.addLineSeries({ color: T.emaSlow, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
      // zone band: line at the zone top, filled down to the base value (= zone bottom)
      zoneBand.current = c.addBaselineSeries({
        baseValue: { type: "price", price: 0 },
        topLineColor: T.accent, topFillColor1: T.zoneSelFill, topFillColor2: T.zoneSelFill,
        bottomLineColor: "transparent", bottomFillColor1: "transparent", bottomFillColor2: "transparent",
        lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => null,
      });
      chart.current = c;
      setReady(true);
    })();
    return () => {
      disposed = true;
      chart.current?.remove();
      chart.current = null;
      candleSeries.current = null;
      zoneBand.current = null;
      zoneLabel.current = null;
      liveZones.current = [];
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
    const newest = data[data.length - 1][0];
    // Full reload when the timeframe changed, or when the data now ends BEFORE the newest bar on the chart
    // (a live bar that started a new candle went away, or the bot restarted with older candles):
    // update() only accepts bars at or after the chart's last bar and would throw.
    if (loadedTf.current !== tf || newest < lastTime.current) {
      s.setData(data.map(toBar));
      loadedTf.current = tf;
    } else {
      try {
        for (const c of data) if (c[0] >= lastTime.current) s.update(toBar(c)); // tail only, keeps zoom
      } catch {
        s.setData(data.map(toBar)); // any other out-of-order case: resync instead of crashing the page
      }
    }
    lastTime.current = newest;

    const periods = signal?.mode === "scalping" ? [9, 21] : [50];
    emaA.current?.setData(emaLine(data, periods[0]));
    emaB.current?.setData(periods[1] ? emaLine(data, periods[1]) : []);
  }, [ready, data, tf, signal?.mode]);

  // zone band (zone filter): from a few candles before the signal to the newest candle
  const zLow = signal?.zone_low ?? null;
  const zHigh = signal?.zone_high ?? null;
  const lastBar = data.length ? data[data.length - 1][0] : 0;
  useEffect(() => {
    const z = zoneBand.current;
    if (!ready || !z) return;
    if (zoneLabel.current) z.removePriceLine(zoneLabel.current);
    zoneLabel.current = null;
    if (!signal || zLow === null || zHigh === null || !data.length) {
      z.setData([]);
      return;
    }
    const from = signal.bar_time - 12 * (TF_SEC[tf] ?? 300);
    z.applyOptions({ baseValue: { type: "price", price: zLow } });
    z.setData(data.filter((k) => k[0] >= from).map((k) => ({ time: k[0] as UTCTimestamp, value: zHigh })));
    const T = theme.current;
    zoneLabel.current = z.createPriceLine({
      price: zHigh, color: T?.accent ?? "", lineVisible: false, axisLabelVisible: true, title: signal.zone_type ?? "ZONE",
      axisLabelColor: T?.accent, axisLabelTextColor: T?.bg,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signal?.id, zLow, zHigh, tf, lastBar]);

  // active OB / FVG zones (pushed by the bot ~every 30 s): one shaded band per zone, from the candle that made it.
  // Series are rebuilt only when the zone list changes; their data follows new candles.
  const zonesKey = JSON.stringify(zones);
  useEffect(() => {
    const c = chart.current;
    const T = theme.current;
    if (!ready || !c || !T) return;
    liveZones.current.forEach((z) => c.removeSeries(z.series));
    liveZones.current = zones.map((zone) => {
      const bull = zone[1] === 1;
      const lineColor = bull ? T.bullLine : T.bearLine;
      const fill = bull ? T.bullFill : T.bearFill;
      const series = c.addBaselineSeries({
        baseValue: { type: "price", price: zone[2] },
        topLineColor: lineColor, topFillColor1: fill, topFillColor2: fill,
        bottomLineColor: "transparent", bottomFillColor1: "transparent", bottomFillColor2: "transparent",
        lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => null, // a far-away zone must not squash the candles
      });
      series.createPriceLine({
        price: zone[3], color: lineColor, lineVisible: false, axisLabelVisible: true, title: zone[0],
        axisLabelColor: bull ? T.buy : T.sell, axisLabelTextColor: T.bg,
      });
      return { series, zone };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey]);

  useEffect(() => {
    if (!ready || !data.length) return;
    const tfSec = TF_SEC[tf] ?? 300;
    for (const { series, zone } of liveZones.current) {
      // born = close time of the M15 candle that made the zone; start at the chart candle containing it
      const from = zone[4] - tfSec;
      series.setData(data.filter((k) => k[0] >= from).map((k) => ({ time: k[0] as UTCTimestamp, value: zone[3] })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey, tf, lastBar, data.length]);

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
    const T = theme.current;
    if (!ready || !s || !c || !T) return;

    priceLines.current.forEach((l) => s.removePriceLine(l));
    priceLines.current = [];
    s.setMarkers([]);

    if (signal) {
      // lineStyle: 1 = dotted, 2 = dashed. Axis tags: dark text on the line colour.
      const line = (price: number, color: string, title: string, lineStyle: 1 | 2) =>
        s.createPriceLine({
          price, color, lineWidth: 1, lineStyle, axisLabelVisible: true, title,
          axisLabelColor: color, axisLabelTextColor: T.bg,
        });
      priceLines.current = [
        signal.status === "pending" ? line(signal.entry, T.text, `${signal.side} LIMIT`, 2) : line(signal.entry, T.text, "ENTRY", 1),
        line(signal.sl, T.sell, "SL", 2),
        line(signal.tp, T.buy, "TP", 2),
      ];
      if (candles.some((k) => k[0] === signal.bar_time)) {
        const buy = signal.side === "BUY";
        s.setMarkers([{
          time: signal.bar_time as UTCTimestamp,
          position: buy ? "belowBar" : "aboveBar",
          shape: buy ? "arrowUp" : "arrowDown",
          color: buy ? T.buy : T.sell,
          text: signal.status === "pending" ? `${signal.side} LIMIT` : signal.side,
        }]);
      }
    }
    if (hasData) c.timeScale().setVisibleLogicalRange({ from: candles.length - 90, to: candles.length + 6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signal?.id, signal?.status === "pending", tf, hasData]);

  // time left in the current candle. Broker clock = local clock + broker's UTC offset
  // (rounded to half-hours, so an old tick in a quiet market doesn't skew it)
  let countdown: string | null = null;
  const tfSec = TF_SEC[tf];
  if (live?.time && tfSec && data.length) {
    const offset = Math.round((live.time - now / 1000) / 1800) * 1800;
    const left = data[data.length - 1][0] + tfSec - (now / 1000 + offset);
    if (left >= 0 && left <= tfSec) countdown = fmtClock(left);
  }

  // text alternative for the canvas
  const last = data.length ? data[data.length - 1][4] : null;
  const alt = [
    `XAUUSD ${tf} candlestick chart.`,
    last === null ? "No candles yet." : `Last close ${last.toFixed(2)}.`,
    signal ? `Selected ${signal.side}${signal.status === "pending" ? " limit signal, waiting for its entry" : " signal"}: entry ${signal.entry.toFixed(2)}, stop loss ${signal.sl.toFixed(2)}, take profit ${signal.tp.toFixed(2)}.` : "",
    zones.length ? `${zones.length} Order Block / FVG zones shown.` : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="chart-stage" role="img" aria-label={alt}>
      <div ref={box} className="chart-box" />
      {countdown && (
        <div className="candle-timer mono" title={`Time left until the next ${tf} candle`}>
          {tf} · {countdown}
        </div>
      )}
    </div>
  );
}
