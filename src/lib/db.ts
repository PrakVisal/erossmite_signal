import { neon } from "@neondatabase/serverless";

type Sql = ReturnType<typeof neon>;
let client: Sql | null = null;

function sql(): Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = neon(url);
  }
  return client;
}

let ready: Promise<void> | null = null;

/** Telegram user ids are positive integers below 2^53 (Telegram guarantees at most 52 significant bits). */
export function isTelegramId(v: string): boolean {
  return /^[1-9]\d{0,15}$/.test(v) && Number(v) <= Number.MAX_SAFE_INTEGER;
}

/** The Owner: ADMIN_TELEGRAM_ID (null when not set). Always admin + active; cannot be changed on the Users page. */
export function ownerTelegramId(): string | null {
  const id = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  return isTelegramId(id) ? id : null;
}

/**
 * Upserts the Owner as an active admin. Other admins are promoted / demoted by the Owner on the Users page
 * (and stay as they are here). Nobody else can grant "admin".
 */
async function seedAdmin(db: Sql): Promise<void> {
  const id = ownerTelegramId();
  if (!id) return; // not configured: no Owner
  await db.query(
    `INSERT INTO users (telegram_id, role, active) VALUES ($1::bigint, 'admin', true)
     ON CONFLICT (telegram_id) DO UPDATE SET role = 'admin', active = true`,
    [id],
  );
}

/** Creates the tables on first use, so there is no manual migration step. */
function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = sql();
      await db.query(`CREATE TABLE IF NOT EXISTS signals (
        id          text PRIMARY KEY,
        mode        text NOT NULL,
        symbol      text NOT NULL,
        side        text NOT NULL,
        entry       double precision NOT NULL,
        sl          double precision NOT NULL,
        tp          double precision NOT NULL,
        rr          double precision NOT NULL,
        entry_tf    text NOT NULL,
        trend_tf    text NOT NULL,
        rsi         double precision,
        atr         double precision,
        bar_time    bigint NOT NULL,
        status      text NOT NULL DEFAULT 'open',
        r_result    double precision,
        created_at  timestamptz NOT NULL DEFAULT now(),
        closed_at   timestamptz
      )`);
      await db.query(`CREATE INDEX IF NOT EXISTS signals_created_idx ON signals (created_at DESC)`);
      // zone filter (OB / FVG) the signal passed; null for older rows and when the filter is off
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS zone_type text`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS zone_low double precision`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS zone_high double precision`);
      // manual signals (sent by an admin); older and bot rows keep the defaults
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'bot'`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS order_type text NOT NULL DEFAULT 'market'`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS created_by bigint`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS expires_at timestamptz`); // queue deadline
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS filled_at timestamptz`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS track_from bigint`); // broker time the trade started
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS reject_reason text`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS admin_note text`); // private, admins only (older manual signals)
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS description text`); // public: the confirmation
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS idempotency_key text`);
      // limit orders: minutes asked for (0 = until the session ends), end of validity (real and broker clock),
      // and the Telegram message the follow-ups reply to
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS valid_min integer`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS valid_until timestamptz`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS valid_broker bigint`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS message_id bigint`);
      await db.query(`ALTER TABLE signals ADD COLUMN IF NOT EXISTS cancel_reason text`);
      await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS signals_idem_idx ON signals (created_by, idempotency_key)
        WHERE idempotency_key IS NOT NULL`);
      await db.query(`CREATE TABLE IF NOT EXISTS candles (
        symbol     text NOT NULL,
        tf         text NOT NULL,
        data       jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (symbol, tf)
      )`);
      await db.query(`CREATE TABLE IF NOT EXISTS live (
        symbol     text PRIMARY KEY,
        bid        double precision,
        ask        double precision,
        broker_time bigint,
        bars       jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
      await db.query(`ALTER TABLE live ADD COLUMN IF NOT EXISTS broker_time bigint`);
      await db.query(`CREATE TABLE IF NOT EXISTS kv (
        key        text PRIMARY KEY,
        value      jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
      await db.query(`CREATE TABLE IF NOT EXISTS users (
        id          bigserial PRIMARY KEY,
        telegram_id bigint NOT NULL UNIQUE,
        username    text,
        first_name  text,
        label       text,
        role        text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'viewer')),
        active      boolean NOT NULL DEFAULT true,
        created_at  timestamptz NOT NULL DEFAULT now(),
        last_login  timestamptz
      )`);
      // Telegram deep-link login: one row per "Log in" click, single use, expires after a few minutes.
      await db.query(`CREATE TABLE IF NOT EXISTS login_requests (
        id          bigserial PRIMARY KEY,
        token_hash  text NOT NULL UNIQUE,
        secret_hash text NOT NULL UNIQUE,
        code        text NOT NULL,
        telegram_id bigint,
        status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','used')),
        created_at  timestamptz NOT NULL DEFAULT now(),
        expires_at  timestamptz NOT NULL
      )`);
      // Server-side sessions: one row per logged-in device. The cookie carries a random key; only its hash is stored.
      await db.query(`CREATE TABLE IF NOT EXISTS sessions (
        id         bigserial PRIMARY KEY,
        token_hash text NOT NULL UNIQUE,
        user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device     text,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_seen  timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL
      )`);
      await db.query(`CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id)`);
      // email replaces the old free-text label on the Users page (label is kept, unused, so no data is lost)
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email text`);
      // signed up in the login bot with their broker email, waiting for an admin to activate them
      await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS signup boolean NOT NULL DEFAULT false`);
      await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email)) WHERE email IS NOT NULL`);
      // Activity log (admin page "Activity"). Names are copied in, so entries stay readable after a user is deleted.
      await db.query(`CREATE TABLE IF NOT EXISTS audit_log (
        id         bigserial PRIMARY KEY,
        at         timestamptz NOT NULL DEFAULT now(),
        actor_id   bigint REFERENCES users(id) ON DELETE SET NULL,
        actor      text NOT NULL,
        action     text NOT NULL,
        target     text,
        detail     text
      )`);
      await db.query(`CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC)`);
      await seedAdmin(db);
    })().catch((e) => {
      ready = null; // retry on the next request
      throw e;
    });
  }
  return ready;
}

/** Run a parameterised query ($1, $2 ...) and get plain row objects back. */
export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const rows = await sql().query(text, params);
  return rows as unknown as T[];
}
