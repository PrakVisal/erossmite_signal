# XAUUSD Signals – Frontend

Next.js 15 (App Router) + React 19 + TypeScript dashboard for gold trading signals.
Data lives in Neon Postgres. A Python bot (`../backend`) pushes signals/candles via `/api/bot/*`.

## Commands
- `npm run dev` – local dev server
- `npm run typecheck` – must pass before any task is "done"
- `npm run build` – run before saying a change is ready to deploy

## Structure
- `src/app/(app)/` – logged-in pages (dashboard, history, settings)
- `src/app/api/` – route handlers. `api/bot/*` = bot ingest (bearer token), others = user session
- `src/lib/` – server logic: `db.ts` (SQL client + schema), `store.ts` (queries), `auth.ts` (JWT session, Edge-safe),
  `secure.ts` (Node-only: `botAuth`, `safeEqual`, `fail`, `noStore`), `settings.ts`, `format.ts`, `types.ts` (shared types)
- `src/components/` – UI components, `src/hooks/` – client hooks (`usePoll`)
- `src/middleware.ts` – guards every route except `/login`, `/api/login`, `/api/bot`, `/api/telegram/webhook`
  (the webhook checks Telegram's secret_token header = `TELEGRAM_WEBHOOK_SECRET`)

## Conventions
- TypeScript strict; no `any` – use `unknown` and narrow. Shared types go in `lib/types.ts`.
- Server Components by default; add `"use client"` only when a component needs state, effects or browser APIs.
- All SQL lives in `lib/db.ts` / `lib/store.ts`, never in components or route files.
- Route handlers: `export const dynamic = "force-dynamic"`, return errors with `fail(msg, status)`,
  send `noStore` headers on data responses.
- Keep files small and focused; reuse or extend existing helpers instead of adding near-duplicates.
- No new npm dependency without asking me first (say why it's needed and its size).
- Use the `@/` import alias.

## Security rules (must follow)
- Every new `/api/*` route is protected by middleware automatically. Never add a path to `PUBLIC` without asking.
- Every `/api/bot/*` handler must call `botAuth(req)` first and return early if denied.
- Validate every request body field by hand (type, range, length) like `api/bot/signal/route.ts`. Never trust client input.
- SQL: parameterized queries only (tagged template or `$1` params). Never build SQL by string concatenation.
- Compare secrets with `safeEqual`, never `===`.
- `lib/secure.ts` uses `node:crypto` → never import it from `middleware.ts` (Edge runtime).
- Secrets only in `.env` (`DATABASE_URL`, `TELEGRAM_LOGIN_BOT_TOKEN`, `AUTH_SECRET`, `INGEST_API_KEY`).
  Never hardcode, log, or send them to the client; never give them a `NEXT_PUBLIC_` prefix.
- Every user-facing route handler starts with `guard("viewer")` or `guard("admin")` from `lib/guard.ts`
  (re-checks the session row in `sessions` + role + `active` in the database). The Owner is `ADMIN_TELEGRAM_ID`;
  only the Owner can promote / demote admins. Who may change whom: `lib/permissions.ts` (route + UI both use it).
  Log admin actions with `addAudit()` (store.ts); never put secrets or tokens in the log.
  Session lifetimes: `SESSION_LIMITS` in `lib/auth.ts`. The cookie's token lives `ACCESS_TTL` (10 min) and is renewed
  at `/api/login/refresh` (database check); `verifyExpiredSession` is only for renewing, never for access.
- `sharedCache` headers (lib/secure.ts) let Vercel's CDN serve one copy to all viewers, skipping the route's database
  check: use them ONLY for data that is identical for every viewer. Never for admin, user or per-user data.
- Never read or print `.env`. When a new env var is needed, add it to `.env.example` with a comment.
- Error messages sent to the client must not leak stack traces or DB details.
- Avoid `dangerouslySetInnerHTML`.

## Performance
- Vercel bills per function call (Hobby limit 1M a month; see `FIX_VERCEL_POLLING.md`). Make calls depend on time, not on viewers.
- Poll only with `usePoll` (stops while hidden and after 10 min idle, backs off on errors, never faster than 10 s);
  don't poll faster than the data changes. The dashboard's frequent data comes from ONE call, `/api/snapshot`.
- No SSE or long-lived connections on Vercel. The bot makes one `/api/bot/sync` call per cycle; add new bot data to it.
- Real-time price comes from the bot itself (`backend/live_server.py` via Cloudflare Tunnel) with a 5-minute token from
  `/api/live-token` (`lib/live-token.ts`, `LIVE_STREAM_SECRET`); `useLiveStream` falls back to the snapshot.
- Manual signals (`lib/manual.ts`, `/admin/manual`, spec `MANUAL_SIGNALS.md`): the website saves `queued`, the admin's browser
  carries a signed copy to the bot (`POST /manual`), and `openManual()` (`queued` -> `open`, once) decides before Telegram.
  Viewer queries and stats must keep the `REAL` status filter in `store.ts`; never send `source`, `created_by` or
  `admin_note` to viewers. `description` (the signal confirmation) is public.
  Limits: `queued` -> `pending` -> `open` (filled) | `not_filled` | `cancelled`, each step one guarded UPDATE in `store.ts`.
  Viewers may see `pending` (`VISIBLE`), but statistics count `REAL` only.
- USD news: `/api/news` reads the Forex Factory feed at most once an hour (`claimNewsLoad`), never from the browser. Display only.
- Market context (`lib/context.ts`, `MarketContext.tsx`, spec `MARKET_CONTEXT.md`): broker prices ride on `/api/bot/sync` (`context`)
  and `/api/snapshot`; no own route or polling. TradingView only on scroll / tap / calendar open, never on first load. Display only.
- Smart-money levels (`lib/smc.ts` rules, `lib/smc-overlay.ts` drawing): computed in the browser from the open timeframe's closed candles.
  Display only, separate from the bot's M15 zone filter (`backend/smc_zones.py`). The order idea is for admins only (`useRole`): unproven.
- Select only the columns needed and add `LIMIT` to list queries.
- Keep heavy client libraries lazy-loaded (see `lightweight-charts` dynamic import in `SignalChart.tsx`).

## Workflow
- For non-trivial changes, explain the plan briefly before editing.
- After changes, run `npm run typecheck` and report the result honestly.
- Add a line to `CHANGELOG.md` for user-visible changes.
- Don't commit or push unless I ask. Never commit `.env`.
- If unsure about a trading-logic rule (SL/TP, RR, timeframes), ask – don't guess.
