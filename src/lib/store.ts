import { CONTEXT_STALE_SEC } from "./context";
import { q } from "./db";
import { MANUAL, type ManualInput } from "./manual";
import type { NewsEvent } from "./news";
import { DEFAULTS, sanitize, type Settings } from "./settings";
import type {
  ContextItem,
  MarketContextData,
  AdminUserRow, AppUser, AuditEntry, Candle, DeviceSession, ChartZones, Heartbeat, LiveTick, ManualRow, Mode, PendingLimit, QueuedManual, Role, Signal,
  SignalStatus, Stats, ZoneType,
} from "./types";

const SYMBOL = "XAUUSD";

/** bigint/numeric columns are cast so the driver returns JS numbers. */
const SIGNAL_COLS = `id, mode, symbol, side, entry, sl, tp, rr, entry_tf, trend_tf, rsi, atr,
  bar_time::float8 AS bar_time, zone_type, zone_low, zone_high, status, r_result, created_at, closed_at,
  CASE WHEN status = 'pending' THEN valid_until END AS valid_until, description`;

// ---------------------------------------------------------------- settings
export async function getSettings(): Promise<Settings> {
  const rows = await q<{ value: unknown }>(`SELECT value FROM kv WHERE key = 'settings'`);
  return rows.length ? sanitize(rows[0].value) : DEFAULTS;
}

export async function saveSettings(s: Settings): Promise<void> {
  await q(
    `INSERT INTO kv (key, value, updated_at) VALUES ('settings', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(s)],
  );
}

// --------------------------------------------------------------- heartbeat
export async function saveHeartbeat(hb: Heartbeat): Promise<void> {
  await q(
    `INSERT INTO kv (key, value, updated_at) VALUES ('heartbeat', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(hb)],
  );
}

export async function getHeartbeat(): Promise<{ heartbeat: Heartbeat | null; age_sec: number | null }> {
  const rows = await q<{ value: Heartbeat; age: number }>(
    `SELECT value, EXTRACT(EPOCH FROM (now() - updated_at))::float8 AS age FROM kv WHERE key = 'heartbeat'`,
  );
  return rows.length ? { heartbeat: rows[0].value, age_sec: rows[0].age } : { heartbeat: null, age_sec: null };
}

// -------------------------------------------------------------------- live
/** Latest bid/ask + newest candles per timeframe (forming one last), sent by the bot with each sync. */
export async function saveLive(
  bid: number | null, ask: number | null, time: number | null, bars: Record<string, Candle[]>, symbol = SYMBOL,
): Promise<void> {
  await q(
    `INSERT INTO live (symbol, bid, ask, broker_time, bars, updated_at) VALUES ($1, $2, $3, $4, $5::jsonb, now())
     ON CONFLICT (symbol) DO UPDATE SET bid = EXCLUDED.bid, ask = EXCLUDED.ask, broker_time = EXCLUDED.broker_time,
       bars = EXCLUDED.bars, updated_at = now()`,
    [symbol, bid, ask, time, JSON.stringify(bars)],
  );
}

export async function getLive(symbol = SYMBOL): Promise<LiveTick | null> {
  const rows = await q<LiveTick>(
    `SELECT bid, ask, broker_time::float8 AS time, bars, (EXTRACT(EPOCH FROM updated_at) * 1000)::float8 AS ts,
            EXTRACT(EPOCH FROM (now() - updated_at))::float8 AS age_sec
     FROM live WHERE symbol = $1`,
    [symbol],
  );
  const row = rows[0];
  if (!row) return null;
  // rows written by older bots hold one candle per timeframe instead of a list
  const bars: Record<string, Candle[]> = {};
  for (const [tf, v] of Object.entries((row.bars ?? {}) as Record<string, unknown>)) {
    if (Array.isArray(v) && v.length) bars[tf] = (typeof v[0] === "number" ? [v] : v) as Candle[];
  }
  return { ...row, bars };
}

// ----------------------------------------------------------------- signals
/** WHERE clause + params shared by the signal list and its count (values always go through $n params). */
/** Trades only, for the statistics: queued, refused, pending, cancelled and never filled ones do not count. */
const REAL = `status IN ('open', 'tp', 'sl', 'expired')`;

/** What viewers may see: trades plus limits waiting for their entry. Nothing else ever reaches them. */
const VISIBLE = `status IN ('open', 'tp', 'sl', 'expired', 'pending')`;

function signalFilter(opts: { mode?: Mode; status?: SignalStatus }): { where: string; params: unknown[] } {
  const where: string[] = [VISIBLE];
  const params: unknown[] = [];
  if (opts.mode) {
    params.push(opts.mode);
    where.push(`mode = $${params.length}`);
  }
  if (opts.status) {
    params.push(opts.status);
    where.push(`status = $${params.length}`);
  }
  return { where: "WHERE " + where.join(" AND "), params };
}

export async function listSignals(opts: { mode?: Mode; status?: SignalStatus; limit: number; offset?: number }): Promise<Signal[]> {
  const { where, params } = signalFilter(opts);
  params.push(opts.limit, opts.offset ?? 0);
  // id breaks ties, so the order (and with it every page) is stable
  return q<Signal>(
    `SELECT ${SIGNAL_COLS} FROM signals ${where}
     ORDER BY created_at DESC, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
}

/** How many signals match the filter (for the pager). */
export async function countSignals(opts: { mode?: Mode; status?: SignalStatus }): Promise<number> {
  const { where, params } = signalFilter(opts);
  const rows = await q<{ n: number }>(`SELECT count(*)::int AS n FROM signals ${where}`, params);
  return rows[0]?.n ?? 0;
}

type TrackedSignal = Signal & { track_from: number | null; order_type: string };

/** For the bot's outcome tracker. `track_from` (broker time) is set for manual signals only. */
export async function listOpenSignals(): Promise<TrackedSignal[]> {
  return q<TrackedSignal>(`SELECT ${SIGNAL_COLS}, order_type, track_from::float8 AS track_from FROM signals WHERE status = 'open' ORDER BY created_at LIMIT 50`);
}

export async function getStats(mode?: Mode): Promise<Stats> {
  const rows = await q<Omit<Stats, "win_rate" | "avg_r">>(
    `SELECT
       count(*) FILTER (WHERE status = 'pending')::int AS pending,
       count(*) FILTER (WHERE status = 'open')::int    AS open,
       count(*) FILTER (WHERE status = 'tp')::int      AS wins,
       count(*) FILTER (WHERE status = 'sl')::int      AS losses,
       count(*) FILTER (WHERE status = 'expired')::int AS expired,
       count(*) FILTER (WHERE ${REAL} AND created_at >= now() - interval '24 hours')::int AS last_24h,
       COALESCE(sum(r_result) FILTER (WHERE status IN ('tp','sl')), 0)::float8 AS total_r
     FROM signals WHERE ${VISIBLE} AND ($1::text IS NULL OR mode = $1::text)`,
    [mode ?? null],
  );
  const r = rows[0];
  const closed = r.wins + r.losses;
  return { ...r, win_rate: closed ? r.wins / closed : null, avg_r: closed ? r.total_r / closed : null };
}

export async function insertSignal(s: {
  id: string; mode: Mode; symbol: string; side: "BUY" | "SELL"; entry: number; sl: number; tp: number; rr: number;
  entry_tf: string; trend_tf: string; rsi: number | null; atr: number | null; bar_time: number;
  zone_type: ZoneType | null; zone_low: number | null; zone_high: number | null;
}): Promise<boolean> {
  const rows = await q(
    `INSERT INTO signals (id, mode, symbol, side, entry, sl, tp, rr, entry_tf, trend_tf, rsi, atr, bar_time,
                          zone_type, zone_low, zone_high)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [s.id, s.mode, s.symbol, s.side, s.entry, s.sl, s.tp, s.rr, s.entry_tf, s.trend_tf, s.rsi, s.atr, s.bar_time,
     s.zone_type, s.zone_low, s.zone_high],
  );
  return rows.length > 0;
}

export async function closeSignal(id: string, status: "tp" | "sl" | "expired", r: number): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = $2, r_result = $3, closed_at = now()
     WHERE id = $1 AND status = 'open' RETURNING id`,
    [id, status, r],
  );
  return rows.length > 0;
}

// --------------------------------------------------------- manual signals
const QUEUED_COLS = `id, mode, side, order_type, entry, valid_min, sl, tp, entry_tf, trend_tf, description,
  floor(EXTRACT(EPOCH FROM expires_at))::float8 AS exp`;

/** How many of an admin's signals count for the hourly limit (refused and timed-out ones do not). */
const HOUR_COUNT = `SELECT count(*)::int FROM signals WHERE source = 'manual' AND created_by = $1::bigint
  AND created_at > now() - interval '1 hour' AND status <> 'rejected' AND NOT (status = 'queued' AND expires_at <= now())`;

export async function manualLeft(uid: string): Promise<number> {
  const rows = await q<{ n: number }>(`SELECT (${HOUR_COUNT}) AS n`, [uid]);
  return Math.max(0, MANUAL.perHour - (rows[0]?.n ?? 0));
}

/** Saves the signal as `queued`. The same key returns the first row again; no row = hourly limit reached. */
export async function queueManual(m: ManualInput & { id: string; uid: string; entry_tf: string; trend_tf: string }):
Promise<{ row: QueuedManual | null; created: boolean }> {
  const added = await q<QueuedManual>(
    `INSERT INTO signals (id, mode, symbol, side, entry, sl, tp, rr, entry_tf, trend_tf, bar_time, status, source,
                          created_by, expires_at, description, idempotency_key, order_type, valid_min)
     SELECT $2::text, $3::text, $4::text, $5::text, $6::float8, $7::float8, $8::float8,
            round((abs($8::float8 - $6::float8) / abs($6::float8 - $7::float8))::numeric, 2)::float8,
            $9::text, $10::text, EXTRACT(EPOCH FROM now())::bigint, 'queued', 'manual',
            $1::bigint, now() + make_interval(secs => $11::int), $12::text, $13::text, $15::text, $16::int
     WHERE (${HOUR_COUNT}) < $14::int
     ON CONFLICT DO NOTHING RETURNING ${QUEUED_COLS}`,
    [m.uid, m.id, m.mode, SYMBOL, m.side, m.entry, m.sl, m.tp, m.entry_tf, m.trend_tf, MANUAL.queueSec, m.description, m.key,
     MANUAL.perHour, m.order_type, m.valid_min],
  );
  if (added.length) return { row: added[0], created: true };
  const same = await q<QueuedManual>(
    `SELECT ${QUEUED_COLS} FROM signals WHERE created_by = $1::bigint AND idempotency_key = $2`, [m.uid, m.key]);
  return { row: same[0] ?? null, created: false };
}

/** queued -> open, once and only in time. The identical call again (a retry after a lost answer) is also true. */
export async function openManual(m: {
  id: string; symbol: string; entry: number; rr: number; bar_time: number; track_from: number;
}): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = 'open', symbol = $2, entry = $3::float8, rr = $4::float8, bar_time = $5::bigint,
            track_from = $6::bigint, filled_at = COALESCE(filled_at, now())
     WHERE id = $1 AND source = 'manual' AND order_type = 'market'
       AND ((status = 'queued' AND expires_at > now())
         OR (status = 'open' AND track_from = $6::bigint AND entry = $3::float8)) RETURNING id`,
    [m.id, m.symbol, m.entry, m.rr, m.bar_time, m.track_from],
  );
  return rows.length > 0;
}

/** queued -> pending, once and only in time (a repeat of the identical call is also true). */
export async function placeLimit(m: {
  id: string; symbol: string; rr: number; bar_time: number; track_from: number; valid_until: number; valid_broker: number;
}): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = 'pending', symbol = $2, rr = $3::float8, bar_time = $4::bigint, track_from = $5::bigint,
            valid_until = to_timestamp($6::float8), valid_broker = $7::bigint
     WHERE id = $1 AND source = 'manual' AND order_type = 'limit'
       AND ((status = 'queued' AND expires_at > now()) OR (status = 'pending' AND track_from = $5::bigint)) RETURNING id`,
    [m.id, m.symbol, m.rr, m.bar_time, m.track_from, m.valid_until, m.valid_broker],
  );
  return rows.length > 0;
}

/** pending -> open: the entry was touched. From here it is tracked like any other signal. */
export async function fillLimit(id: string, trackFrom: number, barTime: number): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = 'open', track_from = $2::bigint, bar_time = $3::bigint, filled_at = COALESCE(filled_at, now())
     WHERE id = $1 AND order_type = 'limit'
       AND (status = 'pending' OR (status = 'open' AND track_from = $2::bigint)) RETURNING id`,
    [id, trackFrom, barTime],
  );
  return rows.length > 0;
}

/** pending -> not_filled / cancelled. Never after a fill. */
export async function endLimit(id: string, status: "not_filled" | "cancelled", reason: string): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = $2, cancel_reason = $3, closed_at = COALESCE(closed_at, now())
     WHERE id = $1 AND order_type = 'limit' AND status IN ('pending', $2) RETURNING id`,
    [id, status, reason],
  );
  return rows.length > 0;
}

export async function setMessageId(id: string, messageId: number): Promise<boolean> {
  const rows = await q(`UPDATE signals SET message_id = $2::bigint WHERE id = $1 AND source = 'manual' RETURNING id`, [id, messageId]);
  return rows.length > 0;
}

/** Cancels a signal the bot has not taken yet. Otherwise its current status, or null when there is no such signal. */
export async function cancelQueued(id: string): Promise<{ cancelled: boolean; status: string | null }> {
  const done = await q(
    `UPDATE signals SET status = 'cancelled', cancel_reason = 'cancelled before it was sent', closed_at = now()
     WHERE id = $1 AND source = 'manual' AND status = 'queued' AND expires_at > now() RETURNING id`, [id]);
  if (done.length) return { cancelled: true, status: "cancelled" };
  const rows = await q<{ status: string }>(`SELECT status FROM signals WHERE id = $1 AND source = 'manual'`, [id]);
  return { cancelled: false, status: rows[0]?.status ?? null };
}

/** For the bot: every limit it has to watch. */
export async function listPendingLimits(): Promise<PendingLimit[]> {
  return q<PendingLimit>(
    `SELECT id, mode, side, entry, sl, tp, rr, entry_tf, trend_tf, track_from::float8 AS track_from,
            floor(EXTRACT(EPOCH FROM valid_until))::float8 AS valid_until, valid_broker::float8 AS valid_broker,
            message_id::float8 AS message_id
     FROM signals WHERE status = 'pending' ORDER BY created_at LIMIT 100`,
  );
}

export async function rejectManual(id: string, reason: string): Promise<boolean> {
  const rows = await q(
    `UPDATE signals SET status = 'rejected', reject_reason = $2, closed_at = now()
     WHERE id = $1 AND source = 'manual' AND status = 'queued' RETURNING id`,
    [id, reason],
  );
  return rows.length > 0;
}

/** Newest manual signals with every status, for admins only (contains who sent it and older private notes). */
export async function listManual(limit: number): Promise<ManualRow[]> {
  return q<ManualRow>(
    `SELECT s.id, s.mode, s.side, s.entry, s.sl, s.tp, s.rr, s.entry_tf, s.trend_tf,
            CASE WHEN s.status = 'queued' AND s.expires_at <= now() THEN 'queue_expired' ELSE s.status END AS status,
            s.r_result, s.order_type, s.valid_until, COALESCE(s.reject_reason, s.cancel_reason) AS reason, COALESCE(s.description, s.admin_note) AS description, s.created_at,
            COALESCE(u.email, '@' || u.username, u.first_name, u.telegram_id::text) AS sent_by
     FROM signals s LEFT JOIN users u ON u.id = s.created_by
     WHERE s.source = 'manual' ORDER BY s.created_at DESC, s.id DESC LIMIT $1`,
    [limit],
  );
}

// ------------------------------------------------------------ chart zones
export async function saveZones(z: ChartZones): Promise<void> {
  await q(
    `INSERT INTO kv (key, value, updated_at) VALUES ('zones', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(z)],
  );
}

/** Zones older than 15 min are dropped (bot stopped / session closed), so the chart never shows stale zones. */
export async function getZones(): Promise<ChartZones | null> {
  const rows = await q<{ value: ChartZones }>(
    `SELECT value FROM kv WHERE key = 'zones' AND updated_at > now() - interval '15 minutes'`,
  );
  return rows.length ? rows[0].value : null;
}

// --------------------------------------------------------- market context
/** Prices + states every sync; the lines only when the bot sends them (a new M15 candle), merged per label and
 *  limited to the current cards, so a renamed symbol's old line does not stay. Display only. */
export async function saveContext(items: ContextItem[], lines: Record<string, number[]> | null): Promise<void> {
  await Promise.all([
    q(
      `INSERT INTO kv (key, value, updated_at) VALUES ('context', $1::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(items)],
    ),
    lines
      ? q(
          `INSERT INTO kv (key, value, updated_at) VALUES ('context_lines', $1::jsonb, now())
           ON CONFLICT (key) DO UPDATE SET updated_at = now(), value = (
             SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
             FROM jsonb_each(kv.value || EXCLUDED.value) e WHERE e.key = ANY($2::text[]))`,
          [JSON.stringify(lines), items.map((i) => i.label)],
        )
      : null,
  ]);
}

/** Null when the bot has not sent context for CONTEXT_STALE_SEC (offline, or an older bot). Lines older than 2 days are left out. */
export async function getContext(): Promise<MarketContextData | null> {
  const rows = await q<{ key: string; value: unknown; age: number }>(
    `SELECT key, value, EXTRACT(EPOCH FROM (now() - updated_at))::float8 AS age
     FROM kv WHERE key IN ('context', 'context_lines')`,
  );
  const items = rows.find((r) => r.key === "context");
  if (!items || items.age > CONTEXT_STALE_SEC) return null;
  const lines = rows.find((r) => r.key === "context_lines");
  return {
    items: items.value as ContextItem[],
    lines: lines && lines.age < 2 * 86400 ? (lines.value as Record<string, number[]>) : {},
    age_sec: items.age,
  };
}

// --------------------------------------------------------------- USD news
export async function getNews(): Promise<{ events: NewsEvent[]; age_sec: number } | null> {
  const rows = await q<{ value: NewsEvent[]; age: number }>(
    `SELECT value, EXTRACT(EPOCH FROM (now() - updated_at))::float8 AS age FROM kv WHERE key = 'news'`);
  return rows.length ? { events: rows[0].value, age_sec: rows[0].age } : null;
}

export async function saveNews(events: NewsEvent[]): Promise<void> {
  await q(
    `INSERT INTO kv (key, value, updated_at) VALUES ('news', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(events)],
  );
}

/** True for one caller every 10 minutes: only that one may read the feed (also after a failed try). */
export async function claimNewsLoad(): Promise<boolean> {
  const rows = await q(
    `INSERT INTO kv (key, value, updated_at) VALUES ('news_try', 'true'::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET updated_at = now() WHERE kv.updated_at < now() - interval '10 minutes' RETURNING key`);
  return rows.length > 0;
}

// ----------------------------------------------------------------- candles
export async function saveCandles(tf: string, candles: Candle[], symbol = SYMBOL): Promise<void> {
  await q(
    `INSERT INTO candles (symbol, tf, data, updated_at) VALUES ($1, $2, $3::jsonb, now())
     ON CONFLICT (symbol, tf) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [symbol, tf, JSON.stringify(candles)],
  );
}

export async function getCandles(tf: string, symbol = SYMBOL): Promise<{ candles: Candle[]; age_sec: number } | null> {
  const rows = await q<{ data: Candle[]; age: number }>(
    `SELECT data, EXTRACT(EPOCH FROM (now() - updated_at))::float8 AS age FROM candles WHERE symbol = $1 AND tf = $2`,
    [symbol, tf],
  );
  return rows.length ? { candles: rows[0].data, age_sec: rows[0].age } : null;
}

// ------------------------------------------------------------------- users
// bigint ids are sent as text: JS numbers cannot hold every bigint.
const USER_COLS = `id::text AS id, telegram_id::text AS telegram_id, username, first_name, email, role, active,
  signup, created_at, last_login`;


export async function getUserByTelegramId(telegramId: string): Promise<AppUser | null> {
  const rows = await q<AppUser>(`SELECT ${USER_COLS} FROM users WHERE telegram_id = $1::bigint`, [telegramId]);
  return rows[0] ?? null;
}

/** After a verified Telegram login: refresh the profile fields Telegram sent and stamp last_login. */
export async function touchLogin(id: string, username: string | null, firstName: string | null): Promise<void> {
  await q(`UPDATE users SET username = $2, first_name = $3, last_login = now() WHERE id = $1::bigint`,
    [id, username, firstName]);
}

export async function getUserById(id: string): Promise<AppUser | null> {
  const rows = await q<AppUser>(`SELECT ${USER_COLS} FROM users WHERE id = $1::bigint`, [id]);
  return rows[0] ?? null;
}

export async function listUsers(): Promise<Omit<AdminUserRow, "owner">[]> {
  return q<Omit<AdminUserRow, "owner">>(
    `SELECT ${USER_COLS},
       (SELECT count(*) FROM sessions s WHERE s.user_id = users.id AND s.expires_at > now())::int AS sessions
     FROM users ORDER BY role, created_at LIMIT 500`,
  );
}

/** How many users can log in (active, admins included). Only the number leaves the server; null when the database is unreachable. */
export async function countMembers(): Promise<number | null> {
  try {
    const rows = await q<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE active`);
    return rows[0]?.n ?? null;
  } catch {
    return null;
  }
}

/** True when another user already has this email (case-insensitive). */
export async function emailTaken(email: string, exceptUserId?: string): Promise<boolean> {
  const rows = await q(
    `SELECT 1 FROM users WHERE lower(email) = lower($1) AND ($2::bigint IS NULL OR id <> $2::bigint) LIMIT 1`,
    [email, exceptUserId ?? null],
  );
  return rows.length > 0;
}

/** Adds a viewer. Returns null when the Telegram id already exists. Admins come only from ADMIN_TELEGRAM_ID. */
export async function addViewer(telegramId: string, email: string | null): Promise<AppUser | null> {
  const rows = await q<AppUser>(
    `INSERT INTO users (telegram_id, email, role, active) VALUES ($1::bigint, $2, 'viewer', true)
     ON CONFLICT (telegram_id) DO NOTHING RETURNING ${USER_COLS}`,
    [telegramId, email],
  );
  return rows[0] ?? null;
}

/**
 * Sign-up in the login bot: a new viewer, deactivated until an admin activates them. Someone still waiting may send
 * another email (a typo). "taken" = the email belongs to someone else, "exists" = this Telegram account is already a user.
 */
export async function registerViewer(
  telegramId: string, email: string, username: string | null, firstName: string | null,
): Promise<{ user: AppUser | null; result: "added" | "changed" | "taken" | "exists" }> {
  if (await emailTaken(email, (await getUserByTelegramId(telegramId))?.id)) return { user: null, result: "taken" };
  const added = await q<AppUser>(
    `INSERT INTO users (telegram_id, email, username, first_name, role, active, signup)
     VALUES ($1::bigint, $2, $3, $4, 'viewer', false, true) ON CONFLICT DO NOTHING RETURNING ${USER_COLS}`,
    [telegramId, email, username, firstName],
  );
  if (added.length) return { user: added[0], result: "added" };
  const changed = await q<AppUser>(
    `UPDATE users SET email = $2 WHERE telegram_id = $1::bigint AND signup AND NOT active RETURNING ${USER_COLS}`,
    [telegramId, email],
  ).catch(() => []); // the same email was registered a moment ago by someone else
  if (changed.length) return { user: changed[0], result: "changed" };
  return { user: null, result: (await getUserByTelegramId(telegramId)) ? "exists" : "taken" };
}

/** Sets (or clears) the email of any user, the admin included. Null when the user does not exist. */
export async function setUserEmail(id: string, email: string | null): Promise<AppUser | null> {
  const rows = await q<AppUser>(`UPDATE users SET email = $2 WHERE id = $1::bigint RETURNING ${USER_COLS}`, [id, email]);
  return rows[0] ?? null;
}

// The write helpers below never touch the Owner row (ownerTg), as a second guard behind the route checks.

export async function setUserActive(id: string, active: boolean, ownerTg: string | null): Promise<AppUser | null> {
  const rows = await q<AppUser>(
    `UPDATE users SET active = $2, signup = signup AND NOT $2 WHERE id = $1::bigint AND ($3::bigint IS NULL OR telegram_id <> $3::bigint)
     RETURNING ${USER_COLS}`,
    [id, active, ownerTg],
  );
  return rows[0] ?? null;
}

export async function setUserRole(id: string, role: Role, ownerTg: string | null): Promise<AppUser | null> {
  const rows = await q<AppUser>(
    `UPDATE users SET role = $2 WHERE id = $1::bigint AND ($3::bigint IS NULL OR telegram_id <> $3::bigint)
     RETURNING ${USER_COLS}`,
    [id, role, ownerTg],
  );
  return rows[0] ?? null;
}

export async function deleteUser(id: string, ownerTg: string | null): Promise<boolean> {
  const rows = await q(
    `DELETE FROM users WHERE id = $1::bigint AND ($2::bigint IS NULL OR telegram_id <> $2::bigint) RETURNING id`,
    [id, ownerTg],
  );
  return rows.length > 0;
}

// ---------------------------------------------------------- login requests
// Only hashes of the link token and the browser secret are stored.
export type LoginStatus = "pending" | "approved" | "rejected" | "used" | "expired";

export async function createLoginRequest(tokenHash: string, secretHash: string, code: string, ttlSec: number): Promise<void> {
  await q(`DELETE FROM login_requests WHERE expires_at < now() - interval '1 hour'`);
  await q(
    `INSERT INTO login_requests (token_hash, secret_hash, code, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [tokenHash, secretHash, code, ttlSec],
  );
}

/** First /start with this link: binds it to that Telegram account. Null when unknown, expired or already claimed. */
export async function claimLoginRequest(tokenHash: string, telegramId: string): Promise<{ id: string; code: string } | null> {
  const rows = await q<{ id: string; code: string }>(
    `UPDATE login_requests SET telegram_id = $2::bigint
     WHERE token_hash = $1 AND status = 'pending' AND telegram_id IS NULL AND expires_at > now()
     RETURNING id::text AS id, code`,
    [tokenHash, telegramId],
  );
  return rows[0] ?? null;
}

/** Marks a still-open link as rejected (the Telegram account is not allowed), so the browser can say so. */
export async function rejectLoginToken(tokenHash: string): Promise<void> {
  await q(`UPDATE login_requests SET status = 'rejected' WHERE token_hash = $1 AND status = 'pending' AND expires_at > now()`,
    [tokenHash]);
}

/** Confirm / Cancel button in Telegram. Only the account that claimed the link can decide. */
export async function decideLoginRequest(id: string, telegramId: string, approve: boolean): Promise<boolean> {
  const rows = await q(
    `UPDATE login_requests SET status = $3
     WHERE id = $1::bigint AND telegram_id = $2::bigint AND status = 'pending' AND expires_at > now() RETURNING id`,
    [id, telegramId, approve ? "approved" : "rejected"],
  );
  return rows.length > 0;
}

/**
 * Browser poll. An approved request is consumed here (status -> used) and its Telegram id returned once.
 * Otherwise returns the current status.
 */
export async function pollLoginRequest(secretHash: string): Promise<{ status: LoginStatus; telegram_id: string | null }> {
  const used = await q<{ telegram_id: string }>(
    `UPDATE login_requests SET status = 'used'
     WHERE secret_hash = $1 AND status = 'approved' AND expires_at > now() RETURNING telegram_id::text AS telegram_id`,
    [secretHash],
  );
  if (used.length) return { status: "approved", telegram_id: used[0].telegram_id };
  const rows = await q<{ status: LoginStatus; expired: boolean }>(
    `SELECT status, expires_at <= now() AS expired FROM login_requests WHERE secret_hash = $1`,
    [secretHash],
  );
  const r = rows[0];
  if (!r) return { status: "expired", telegram_id: null };
  const open = r.status === "pending" || r.status === "approved";
  return { status: open && r.expired ? "expired" : r.status === "approved" ? "pending" : r.status, telegram_id: null };
}

// ---------------------------------------------------------------- sessions
export async function insertSession(userId: string, tokenHash: string, device: string, maxSec: number): Promise<void> {
  await q(`DELETE FROM sessions WHERE expires_at < now()`); // housekeeping, cheap
  await q(
    `INSERT INTO sessions (token_hash, user_id, device, expires_at)
     VALUES ($1, $2::bigint, $3, now() + make_interval(secs => $4::float8))`,
    [tokenHash, userId, device, maxSec],
  );
}

/**
 * The per-request check: session exists, belongs to this user, not past its hard limit, used within the idle
 * limit of the user's CURRENT role, and the user is active. `stale` = last_seen older than 5 min (time to touch).
 */
export interface SessionAccess {
  id: string; role: Role; stale: boolean; telegram_id: string; email: string | null; username: string | null;
}

export async function getSessionAccess(
  tokenHash: string, userId: string, idle: Record<Role, number>,
): Promise<SessionAccess | null> {
  const rows = await q<SessionAccess>(
    `SELECT s.id::text AS id, u.role, s.last_seen < now() - interval '5 minutes' AS stale,
            u.telegram_id::text AS telegram_id, u.email, u.username
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.user_id = $2::bigint AND u.active AND s.expires_at > now()
       AND s.last_seen > now() - make_interval(secs => CASE WHEN u.role = 'admin' THEN $3::float8 ELSE $4::float8 END)`,
    [tokenHash, userId, idle.admin, idle.viewer],
  );
  return rows[0] ?? null;
}

/** Sliding idle timeout: written at most every 5 minutes per session, not on every request. */
export async function touchSession(id: string): Promise<void> {
  await q(`UPDATE sessions SET last_seen = now() WHERE id = $1::bigint`, [id]);
}

export async function deleteSessionByHash(tokenHash: string): Promise<void> {
  await q(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
}

export async function listUserSessions(userId: string): Promise<DeviceSession[]> {
  return q<DeviceSession>(
    `SELECT id::text AS id, COALESCE(device, 'Unknown device') AS device, created_at, last_seen, expires_at
     FROM sessions WHERE user_id = $1::bigint AND expires_at > now() ORDER BY last_seen DESC LIMIT 50`,
    [userId],
  );
}

/** Log out one device (sessionId) or every device of the user. Returns how many were removed. */
export async function deleteUserSessions(userId: string, sessionId?: string): Promise<number> {
  const rows = sessionId
    ? await q(`DELETE FROM sessions WHERE user_id = $1::bigint AND id = $2::bigint RETURNING id`, [userId, sessionId])
    : await q(`DELETE FROM sessions WHERE user_id = $1::bigint RETURNING id`, [userId]);
  return rows.length;
}

// --------------------------------------------------------------- audit log
const AUDIT_KEEP_DAYS = 180;

/** Best effort: a failed log write never blocks the action itself. */
export async function addAudit(
  actorId: string | null, actor: string, action: string, target: string | null = null, detail: string | null = null,
): Promise<void> {
  try {
    await q(
      `INSERT INTO audit_log (actor_id, actor, action, target, detail) VALUES ($1::bigint, $2, $3, $4, $5)`,
      [actorId, actor.slice(0, 120), action.slice(0, 40), target?.slice(0, 160) ?? null, detail?.slice(0, 2000) ?? null],
    );
    if (Math.random() < 0.05) {
      await q(`DELETE FROM audit_log WHERE at < now() - make_interval(days => $1)`, [AUDIT_KEEP_DAYS]);
    }
  } catch {
    /* ignore */
  }
}

/** Newest first; `before` = id of the last entry already shown (paging). */
export async function listAudit(limit: number, before?: string): Promise<AuditEntry[]> {
  return q<AuditEntry>(
    `SELECT id::text AS id, at, actor, action, target, detail FROM audit_log
     WHERE ($1::bigint IS NULL OR id < $1::bigint) ORDER BY id DESC LIMIT $2`,
    [before ?? null, limit],
  );
}
