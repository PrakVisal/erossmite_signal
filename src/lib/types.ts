export type Mode = "swing" | "scalping";
/** `pending` = a limit order waiting for its entry price: shown to viewers, not a trade yet. */
export type SignalStatus = "pending" | "open" | "tp" | "sl" | "expired";
export type ZoneType = "OB" | "FVG";

/** A manual signal waiting for the bot; signManualToken() turns it into the signed token. Server only. */
export interface QueuedManual {
  id: string;
  mode: Mode;
  side: "BUY" | "SELL";
  order_type: OrderType;
  entry: number; // market: the live price the admin saw at Send; limit: the entry the admin asked for
  valid_min: number | null; // limit only: minutes, 0 = until the session ends
  sl: number;
  tp: number;
  entry_tf: string;
  trend_tf: string;
  description: string | null;
  exp: number; // epoch seconds; too late for the bot after this
}

/** `queue_expired` = the bot did not pick it up in time (`expired` is a trade that timed out, as before). */
export type ManualStatus = SignalStatus | "queued" | "rejected" | "queue_expired" | "not_filled" | "cancelled";
export type OrderType = "market" | "limit";

/** A pending limit as the bot needs it (broker times as epoch seconds of the broker clock). */
export interface PendingLimit {
  id: string;
  mode: Mode;
  side: "BUY" | "SELL";
  entry: number;
  sl: number;
  tp: number;
  rr: number;
  entry_tf: string;
  trend_tf: string;
  track_from: number;
  valid_until: number;
  valid_broker: number;
  message_id: number | null;
}

/** Row of the admin's manual list. Never sent to viewers. */
export interface ManualRow {
  id: string;
  mode: Mode;
  side: "BUY" | "SELL";
  entry: number;
  sl: number;
  tp: number;
  rr: number;
  entry_tf: string;
  trend_tf: string;
  status: ManualStatus;
  order_type: OrderType;
  valid_until: string | null;
  r_result: number | null;
  reason: string | null;
  description: string | null;
  sent_by: string | null;
  created_at: string;
}

export interface Signal {
  id: string;
  mode: Mode;
  symbol: string;
  side: "BUY" | "SELL";
  entry: number;
  sl: number;
  tp: number;
  rr: number;
  entry_tf: string;
  trend_tf: string;
  rsi: number | null;
  atr: number | null;
  bar_time: number;
  zone_type: ZoneType | null; // zone filter: the OB / FVG the signal candle was in (null = filter off / older row)
  zone_low: number | null;
  zone_high: number | null;
  status: SignalStatus;
  valid_until: string | null; // pending only
  description: string | null; // confirmation written by the admin (manual signals), shown to subscribers
  r_result: number | null;
  created_at: string;
  closed_at: string | null;
}

/** Active OB / FVG zone for the chart: [kind, dir (1 bullish, -1 bearish), low, high, born (epoch s)]. Display only. */
export type ChartZone = [ZoneType, 1 | -1, number, number, number];
export type ChartZones = Record<Mode, ChartZone[]>;

/** [time, open, high, low, close]  (time = broker-server epoch seconds) */
export type Candle = [number, number, number, number, number];

/** Live price sent by the bot with each sync (~30 s). `bars` = newest candles per timeframe, forming one last. */
export interface LiveTick {
  bid: number | null;
  ask: number | null;
  time: number | null; // broker server time of the last tick, epoch seconds
  bars: Record<string, Candle[]>;
  ts: number; // server time of the update, epoch ms
  symbol?: string; // only in the bot's stream
  context?: ContextItem[]; // only in the bot's stream, at most every 15 s (prices, no lines)
  age_sec: number;
}

/** What the chart needs from the live feed for the timeframe it shows. */
export interface LiveQuote {
  bar: Candle | null;
  time: number | null; // broker server time, for the candle countdown
}

export interface Stats {
  pending: number; // limit orders waiting for their entry: never counted as trades
  open: number;
  wins: number;
  losses: number;
  expired: number;
  last_24h: number;
  total_r: number;
  win_rate: number | null;
  avg_r: number | null;
}

export interface Heartbeat {
  bid: number | null;
  ask: number | null;
  spread: number | null;
  in_session: boolean;
  interval: number;
}

export interface StatusResponse {
  heartbeat: Heartbeat | null;
  age_sec: number | null;
}

export type Role = "admin" | "viewer";

/** Row of the `users` table as sent to the admin page. telegram_id is a string (bigint). */
export interface AppUser {
  id: string;
  telegram_id: string;
  username: string | null;
  first_name: string | null;
  email: string | null;
  role: Role;
  active: boolean;
  signup: boolean; // signed up in the bot and not activated yet
  created_at: string;
  last_login: string | null;
}

/** Users page row: the user plus how many devices are logged in, and whether it is the Owner. */
export interface AdminUserRow extends AppUser {
  sessions: number;
  owner: boolean;
}

/** One line of the activity log. */
export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
}

/** One logged-in device (raw user agent is never sent to the browser, only a short label). */
export interface DeviceSession {
  id: string;
  device: string;
  created_at: string;
  last_seen: string;
  expires_at: string;
}

/** GET /api/snapshot: what the dashboard refreshes every 15 s, in one call. */
export interface Snapshot {
  status: StatusResponse;
  live: LiveTick | null;
  zones: ChartZones | null;
  stats: Stats;
  context: MarketContextData | null; // null = bot offline / older bot
}

// ------------------------------------------------ market context (lib/context.ts)
export type ContextState = "live" | "closed" | "bad";

export interface ContextItem {
  label: string; // e.g. "Silver"
  tv: string | null; // TradingView symbol for the tap-to-open chart, e.g. "OANDA:XAGUSD"
  bid: number | null;
  prev: number | null; // previous daily close
  digits: number;
  state: ContextState; // bad = hidden (wide spread / broken prices), closed = "Market closed"
}

export interface MarketContextData {
  items: ContextItem[];
  lines: Record<string, number[]>; // label -> last 24 h of M15 closes
  age_sec: number;
}

