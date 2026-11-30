export type Mode = "swing" | "scalping";
export type SignalStatus = "open" | "tp" | "sl" | "expired";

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
  status: SignalStatus;
  r_result: number | null;
  created_at: string;
  closed_at: string | null;
}

/** [time, open, high, low, close]  (time = broker-server epoch seconds) */
export type Candle = [number, number, number, number, number];

/** Live price pushed by the bot about every second. `bars` = forming candle per timeframe. */
export interface LiveTick {
  bid: number | null;
  ask: number | null;
  time: number | null; // broker server time of the last tick, epoch seconds
  bars: Record<string, Candle>;
  ts: number; // server time of the update, epoch ms
  age_sec: number;
}

/** What the chart needs from the live feed for the timeframe it shows. */
export interface LiveQuote {
  bar: Candle | null;
  time: number | null; // broker server time, for the candle countdown
}

export interface Stats {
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
