import type { IChartApi, ISeriesApi, ISeriesPrimitive, ISeriesPrimitivePaneView, SeriesAttachedParameter, Time, UTCTimestamp } from "lightweight-charts";
import type { ShownZone, SmcMap } from "./smc";

export type Layer = "ob" | "fvg" | "bos" | "choch" | "sweep" | "pd";
export interface OverlayData { map: SmcMap; zones: ShownZone[]; layers: Record<Layer, boolean> }
export interface OverlayTheme { bull: string; bear: string; bullFill: string; bearFill: string; text: string; bg: string; font: string }

const BREAKS = 4; // newest ones only, so the chart stays readable
const SWEEPS = 3;

type Draw = Parameters<NonNullable<ReturnType<ISeriesPrimitivePaneView["renderer"]>>["draw"]>[0];

/** Draws the smart-money map behind the candles as one canvas layer (no extra chart series, no axis labels). */
export class SmcOverlay implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private update: (() => void) | null = null;
  private data: OverlayData | null = null;
  private labels: ((g: CanvasRenderingContext2D) => void)[] = []; // text waits for the second pass, above the candles and grid lines
  private readonly views: ISeriesPrimitivePaneView[] = [
    { zOrder: () => "bottom", renderer: () => ({ draw: (t: Draw) => this.draw(t) }) },
    { zOrder: () => "top", renderer: () => ({ draw: (t: Draw) => this.drawLabels(t) }) },
  ];

  constructor(private readonly theme: OverlayTheme) {}

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<"Candlestick">;
    this.update = p.requestUpdate;
  }
  detached() {
    this.chart = this.series = this.update = null;
  }
  paneViews() {
    return this.views;
  }
  set(data: OverlayData | null) {
    this.data = data;
    this.update?.();
  }

  private drawLabels(target: Draw) {
    target.useMediaCoordinateSpace(({ context: g }) => {
      g.save();
      g.font = `600 10px ${this.theme.font}`;
      g.textBaseline = "middle";
      for (const paint of this.labels) paint(g);
      g.restore();
    });
  }

  private draw(target: Draw) {
    const { chart, series, data, theme } = this;
    this.labels = [];
    if (!chart || !series || !data) return;
    const { map, zones, layers } = data;
    const ts = chart.timeScale();
    target.useMediaCoordinateSpace(({ context: g, mediaSize: { width, height } }) => {
      const X = (t: number) => ts.timeToCoordinate(t as UTCTimestamp);
      const Y = (p: number) => series.priceToCoordinate(p);
      const taken: [number, number, number, number][] = [];
      /** Text with a dark backing; left out when it would cover another label or leave the plot. */
      const label = (text: string, x: number, y: number, color: string, align: "left" | "center" | "right" = "center") => {
        const w = g.measureText(text).width + 6;
        const left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
        if (left < 0 || left + w > width || y < 7 || y > height - 7) return;
        if (taken.some(([a, b, c, d]) => left < c && left + w > a && y - 7 < d && y + 7 > b)) return;
        taken.push([left, y - 7, left + w, y + 7]);
        this.labels.push((g) => { // the top layer is another canvas: use its own context
          g.globalAlpha = 0.7;
          g.fillStyle = theme.bg;
          g.fillRect(left, y - 7, w, 14);
          g.globalAlpha = 1;
          g.fillStyle = color;
          g.fillText(text, left + 3, y);
        });
      };
      const line = (x1: number, x2: number, y: number, color: string, dash: number[]) => {
        g.strokeStyle = color;
        g.setLineDash(dash);
        g.beginPath();
        g.moveTo(x1, Math.round(y) + 0.5);
        g.lineTo(x2, Math.round(y) + 0.5);
        g.stroke();
        g.setLineDash([]);
      };
      g.save();
      g.font = `600 10px ${theme.font}`;
      g.textBaseline = "middle";
      g.lineWidth = 1;

      for (const z of zones) {
        const x = X(z.from), a = Y(z.hi), b = Y(z.lo);
        if (x === null || a === null || b === null || x > width) continue;
        const color = z.dir === 1 ? theme.bull : theme.bear;
        const h = Math.max(2, b - a);
        g.fillStyle = z.dir === 1 ? theme.bullFill : theme.bearFill;
        g.fillRect(x, a, width - x, h);
        g.globalAlpha = 0.6;
        g.strokeStyle = color;
        g.setLineDash(z.kind === "FVG" ? [3, 3] : []); // solid = order block, dashed = gap
        g.strokeRect(Math.round(x) + 0.5, Math.round(a) + 0.5, width - x + 2, Math.round(h));
        g.setLineDash([]);
        g.globalAlpha = 1;
        label(z.label, width - 12, (a + b) / 2, color, "right");
      }

      for (const b of map.breaks.filter((e) => (e.choch ? layers.choch : layers.bos)).slice(-BREAKS).reverse()) {
        const x1 = X(b.from), x2 = X(b.at), y = Y(b.level);
        if (x1 === null || x2 === null || y === null) continue;
        const color = b.dir === 1 ? theme.bull : theme.bear;
        line(x1, x2, y, color, b.choch ? [] : [5, 3]);
        label(b.choch ? "CHOCH" : "BOS", (x1 + x2) / 2, y - 9 * b.dir, color);
      }

      if (layers.sweep)
        for (const s of map.sweeps.slice(-SWEEPS).reverse()) {
          const x1 = X(s.from), x2 = X(s.at), y = Y(s.level), tip = Y(s.tip);
          if (x1 === null || x2 === null || y === null || tip === null) continue;
          line(x1, x2, y, theme.text, [1, 3]);
          label("Sweep", x2, tip + 10 * s.dir, theme.text);
        }

      const r = layers.pd ? map.range : null;
      const top = r && Y(r.hi), eq = r && Y(r.eq), low = r && Y(r.lo);
      if (r && top !== null && eq !== null && low !== null) {
        g.globalAlpha = 0.6;
        g.fillStyle = theme.bear;
        g.fillRect(width - 5, top, 5, eq - top);
        g.fillStyle = theme.bull;
        g.fillRect(width - 5, eq, 5, low - eq);
        line(Math.max(0, X(r.from) ?? 0), width, eq, theme.text, [6, 5]);
        g.globalAlpha = 1;
        label("50%", width - 12, eq, theme.text, "right");
        label("Premium", width - 12, top + 9, theme.bear, "right");
        label("Discount", width - 12, low - 9, theme.bull, "right");
      }
      g.restore();
    });
  }
}
