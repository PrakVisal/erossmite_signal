// USD news from the public Forex Factory weekly calendar feed. Pure module: the route and the card share it.

export const NEWS_FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"; // current week, no actual results

const IMPACTS = ["High", "Medium", "Low", "Holiday"] as const;
export type Impact = (typeof IMPACTS)[number];

export interface NewsEvent {
  at: number; // epoch ms
  impact: Impact;
  title: string;
  forecast: string;
  previous: string;
}

export interface NewsResponse {
  events: NewsEvent[] | null; // null = never loaded yet
  age_sec: number | null; // since the last successful load
}

const MAX_EVENTS = 150;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Keeps the valid USD events, oldest first. Null when the answer is not the calendar (keep the saved one then). */
export function parseFeed(v: unknown): NewsEvent[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out: NewsEvent[] = [];
  let valid = 0;
  for (const e of v as unknown[]) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const at = typeof o.date === "string" ? Date.parse(o.date) : NaN;
    const title = text(o.title, 120);
    if (!Number.isFinite(at) || !title || !IMPACTS.includes(o.impact as Impact)) continue;
    valid++;
    if (o.country !== "USD" || out.length >= MAX_EVENTS) continue;
    out.push({ at, impact: o.impact as Impact, title, forecast: text(o.forecast, 20), previous: text(o.previous, 20) });
  }
  return valid ? out.sort((a, b) => a.at - b.at) : null;
}

// Always UTC+7, whatever the viewer's own timezone is.
const ZONE_MS = 7 * 3_600_000;
const day = (ms: number) => Math.floor((ms + ZONE_MS) / 86_400_000);

export const newsTime = (ms: number) => new Date(ms + ZONE_MS).toISOString().slice(11, 16);
export const newsDay = (ms: number) =>
  new Date(ms + ZONE_MS).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

const big = (e: NewsEvent) => e.impact === "High" || e.impact === "Medium";

/** Today's events (UTC+7), the time of the next medium / high news today, and the first event after today. */
export function newsToday(events: NewsEvent[], now: number): { today: NewsEvent[]; nextAt: number | null; later: NewsEvent | null } {
  const today = events.filter((e) => day(e.at) === day(now));
  return {
    today,
    nextAt: today.find((e) => big(e) && e.at > now)?.at ?? null,
    later: events.find((e) => day(e.at) > day(now) && e.impact !== "Holiday") ?? null,
  };
}

export const isNext = (e: NewsEvent, nextAt: number | null) => big(e) && e.at === nextAt;
