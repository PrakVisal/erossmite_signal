// Killzones: display only. They never affect signals or the bot's own session window.
// Hours are New York wall-clock time (so they follow US daylight saving); the UI shows them in the viewer's time zone.

export interface Killzone {
  id: "asia" | "london" | "newyork" | "londonclose";
  name: string;
  start: number; // minutes after New York midnight
  end: number;
}

// Change the hours here only.
export const KILLZONES: Killzone[] = [
  { id: "asia", name: "Asia", start: 20 * 60, end: 24 * 60 },
  { id: "london", name: "London", start: 2 * 60, end: 5 * 60 },
  { id: "newyork", name: "New York", start: 7 * 60, end: 10 * 60 },
  { id: "londonclose", name: "London close", start: 10 * 60, end: 12 * 60 },
];

export interface KillzoneWindow {
  zone: Killzone;
  start: number; // ms since epoch
  end: number;
}

export interface KillzoneState {
  current: KillzoneWindow | null;
  next: KillzoneWindow | null;
  /** The running or next upcoming window of every killzone, in KILLZONES order. */
  upcoming: KillzoneWindow[];
}

const DAY = 86_400_000;
const NY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** Minutes New York is ahead of UTC at this instant (negative: -300 or -240). */
function nyOffsetMinutes(ms: number): number {
  const parts = NY.formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((wall - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** Gold is closed from Friday 17:00 to Sunday 18:00 New York time (holidays are not handled). */
function marketClosed(weekday: number, minute: number): boolean {
  return (weekday === 5 && minute >= 17 * 60) || weekday === 6 || (weekday === 0 && minute < 18 * 60);
}

export function killzoneState(now: number): KillzoneState {
  const windows: KillzoneWindow[] = [];
  for (let k = -1; k <= 4; k++) {
    // New York midnight of the day `k` days from today (noon probe keeps it right across a DST change)
    const probe = now + k * DAY;
    const off = nyOffsetMinutes(probe);
    const wall = new Date(probe + off * 60_000);
    const midnightWall = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
    const weekday = new Date(midnightWall).getUTCDay();
    for (const zone of KILLZONES) {
      if (marketClosed(weekday, zone.start)) continue;
      const startOff = nyOffsetMinutes(midnightWall + zone.start * 60_000 - off * 60_000);
      const start = midnightWall + (zone.start - startOff) * 60_000;
      windows.push({ zone, start, end: start + (zone.end - zone.start) * 60_000 });
    }
  }
  windows.sort((a, b) => a.start - b.start);
  const live = windows.filter((w) => w.end > now);
  return {
    current: live.find((w) => w.start <= now) ?? null,
    next: live.find((w) => w.start > now) ?? null,
    upcoming: KILLZONES.flatMap((z) => live.find((w) => w.zone.id === z.id) ?? []),
  };
}

/** "1h 40m", "25m", "2d 3h" */
export function fmtDuration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}
