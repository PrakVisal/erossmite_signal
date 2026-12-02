"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, IPriceLine, ISeriesApi, LineData, UTCTimestamp } from "lightweight-charts";
import { ema } from "@/lib/indicators";
import type { Candle, ChartZone, LiveQuote, Signal } from "@/lib/types";

const GREEN = "#2ebd85";
const RED = "#f6465d";
const GOLD = "#e8b84a";
const BLUE = "#5b9cf5";
const ZONE_LINE = "rgba(232, 184, 74, 0.55)";
const ZONE_FILL = "rgba(232, 184, 74, 0.14)";
const BULL_LINE = "rgba(46, 189, 133, 0.55)";
const BULL_FILL = "rgba(46, 189, 133, 0.10)";
const BEAR_LINE = "rgba(246, 70, 93, 0.55)";
const BEAR_FILL = "rgba(246, 70, 93, 0.10)";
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
      // zone band: line at the zone top, filled down to the base value (= zone bottom)
      zoneBand.current = c.addBaselineSeries({
        baseValue: { type: "price", price: 0 },
        topLineColor: ZONE_LINE, topFillColor1: ZONE_FILL, topFillColor2: ZONE_FILL,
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
    zoneLabel.current = z.createPriceLine({
      price: zHigh, color: ZONE_LINE, lineVisible: false, axisLabelVisible: true, title: signal.zone_type ?? "ZONE",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signal?.id, zLow, zHigh, tf, lastBar]);

  // active OB / FVG zones (pushed by the bot ~every 30 s): one shaded band per zone, from the candle that made it.
  // Series are rebuilt only when the zone list changes; their data follows new candles.
  const zonesKey = JSON.stringify(zones);
  useEffect(() => {
    const c = chart.current;
    if (!ready || !c) return;
    liveZones.current.forEach((z) => c.removeSeries(z.series));
    liveZones.current = zones.map((zone) => {
      const bull = zone[1] === 1;
      const series = c.addBaselineSeries({
        baseValue: { type: "price", price: zone[2] },
        topLineColor: bull ? BULL_LINE : BEAR_LINE, topFillColor1: bull ? BULL_FILL : BEAR_FILL,
        topFillColor2: bull ? BULL_FILL : BEAR_FILL,
        bottomLineColor: "transparent", bottomFillColor1: "transparent", bottomFillColor2: "transparent",
        lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => null, // a far-away zone must not squash the candles
      });
      series.createPriceLine({
        price: zone[3], color: bull ? BULL_LINE : BEAR_LINE, lineVisible: false, axisLabelVisible: true, title: zone[0],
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
