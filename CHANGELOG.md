# Changelog

## 2026-12-29
- Cleaner Order Block / FVG zones on the chart, now found on the timeframe that is open (before, M15 zones were shown on every timeframe). Used zones disappear, overlapping ones become one box, and at most two are drawn on each side of the price. New checkboxes: Order Block, FVG, BOS, CHOCH / MSS, Liquidity Sweep, Premium / Discount. Display only: the bot's signals and its zone filter are unchanged.
- Admins also see an "Order idea" under the chart: which zone to watch and what has to happen before an order. It is not a signal and has not been shown to be profitable; viewers do not see it.

## 2026-12-27
- "Market context" panel below the gold chart: EURUSD, silver and the S&P 500 from the bot's broker feed, each with the price, the change since yesterday's close (+ / − and green / red) and a 24-hour line. "Market closed" at weekends; a card with broken prices is hidden. Tap a card for a larger TradingView chart (one at a time, removed when closed). Below it: the US Dollar Index, the US 10-year yield (daily) and oil from TradingView, loaded only when the panel scrolls into view, and a closed "Today's events" calendar (USD, high impact) that loads only when opened. Fixed note: market context, not a trading signal. The data rides on the existing bot sync and dashboard snapshot (no new calls). Update the website first; an older bot simply sends no cards.

## 2026-12-23
- Sign-up in the login bot: someone new is asked for the email they used to open their broker account. It is saved as a new viewer, deactivated, and shown on the Users page as "Waiting for approval" (with its own filter). An admin checks the email with the broker and presses Approve; the bot then tells the person. While waiting, they can send a corrected email. Users who already have access are not affected.

## 2026-12-18
- "USD news today" card on the dashboard: Forex Factory calendar, USD only, always in UTC+7, with impact, forecast and previous value. Past news fades and the next medium / high one is highlighted. The feed has no actual results and covers the current week. Loaded at most once an hour for everyone (`GET /api/news`); when the feed is down the saved news stays. Display only: the bot's signals do not use it.
- Manual LIMIT signals on "Send signal": entry 0.50 to 20.00 away from the live price, valid for 30 min, 1 h, 4 h or until the end of the day (weekend close at the latest). Viewers see the card as "BUY LIMIT" / "SELL LIMIT" with the status "Waiting for entry" and a dashed entry line on the chart; once the entry is reached it is a normal open signal. An order that is cancelled or never filled disappears for viewers.
- Admins can cancel a signal while it is queued or waiting; a fill a moment earlier wins. The list and Activity show every step with the reason.
- "Description" (the confirmation for the signal, up to 300 characters) replaces the private note on "Send signal". Subscribers see it in Telegram and on the website, in the same place and style as the bot's zone line. Private notes saved before this stay visible to admins only.
- Waiting, cancelled and never filled orders are not counted in any statistic.
- Update the website first, then the bot. A bot that is not updated refuses limit signals.

## 2026-12-17
- Admins can send a MARKET signal by hand (new page "Send signal"): side, type, SL, TP, private note, live price, exact message preview and a confirm step. It goes to the bot through the live tunnel, which checks the live price and posts it to Telegram; on the dashboard it looks like any other signal. Refused when the price moved more than 1.00, the market is closed or reward:risk is outside 1:0.5 to 1:10; never sent when the bot does not pick it up within 3 minutes. At most 5 an hour per admin. Needs the live price stream to be set up and the bot updated.
- Footer wording: signals come from automated rules and from analyst calls added by the team.
- Queued, refused and timed-out manual signals are never shown to viewers and never counted. Who sent what, and the result, is in Activity.
- Update the website first, then the bot.

## 2026-12-13
- Optional real-time price: when `NEXT_PUBLIC_LIVE_URL` and `LIVE_STREAM_SECRET` are set, the dashboard streams the price and newest candles about once a second straight from the bot on the VPS (Cloudflare Tunnel), with no Vercel calls except a 5-minute token (`POST /api/live-token`, full login check, never cached). The stream closes while the tab is hidden or idle and falls back to the 15-second snapshot whenever it is not available. Setup: backend README "Live price stream".

## 2026-12-12
- Shared CDN cache: snapshot, signals, candles, stats and status answers are the same for every viewer, so Vercel's CDN may serve one copy for 15 s (+30 s while refreshing). 100 viewers now cost about the same as 1. Browsers never store them; admin and user data are never cached.
- Login token in the cookie now lasts 10 minutes and is renewed silently every 5 minutes while you use the site (`/api/login/refresh`); the 30 / 90-day "stay logged in" limits are unchanged. A page opened after the token ran out renews it and comes back, so nobody is sent to the login page early. Deactivating or demoting someone now takes effect within 10 minutes on the data routes (pages still at once). Everyone keeps their current login.
- Bot status turns "offline" a little later (60 s margin instead of 10 s), because the status may come from a cached copy.
- Data routes no longer return database error details.
- Far fewer Vercel function calls (the free plan was paused for passing 1M a month). A dashboard tab now makes about 300 calls an hour instead of about 2,100, and none while hidden or idle:
  - New `/api/snapshot`: one call every 15 s returns bot status, the live price with the newest candles, OB/FVG zones and the stats. Replaces the separate status (5 s), stats (15 s) and candles (10 s) polls and the 1-second live stream (`/api/live`, removed).
  - Signal list: every 60 s, and at once when the stats show a new signal or a close, so new signals still appear within about 15 s (sound alert unchanged).
  - Chart history loads once per timeframe (and after a pause); the newest candles arrive with each snapshot. The live price now refreshes every 15 s instead of every second.
  - Polling stops completely in a hidden tab (one refresh when you come back) and after 10 minutes without mouse, key or touch input ("Updates paused … Tap to resume"). After errors it waits 2x, then 4x longer. Nothing polls faster than 10 s.
  - Other pages: bot status in the header every 15 s (was 5 s); History every 60 s (was 20 s).
- `/api/bot/sync` accepts the live price, changed chart history and zones in the same call (the bot makes one call per cycle). The older `/api/bot/live`, `/api/bot/candles` and `/api/bot/zones` stay for older bots. Bot routes no longer return database error details.

## 2026-12-09
- Chart: a **Full screen** button beside the timeframe tabs. The chart card fills the whole display (timeframe tabs, zones switch and signal details stay available); press the button again or Esc to exit. Uses the browser's real full screen where it exists, and fills the page on iPhone.
- Dashboard signals are now paged: 8 cards per page with Prev / page numbers / Next under the list ("1–8 of 57" in the heading; on phones "2 / 7"). The page loads 8 signals instead of 40 on every refresh; older pages refresh every 15 s, the newest every 5 s. Cards stay on screen (dimmed) while the next page loads. The chart keeps its signal when you change page. When a new signal arrives while you are on an older page, a "↑ 1 new signal" button takes you back to the newest; the sound alert still plays.
- `/api/signals` accepts an optional `offset` and then also returns `total`. Its database errors no longer include details.
- ErosSmite Community links (Telegram group, Facebook page, TikTok): three buttons on the login page and a card at the bottom of the dashboard. They open in a new tab. Links are set in `src/lib/community.ts`.
- Member count: a "N members" pill in the header on every page, and "N members already inside" on the login page. It counts active users (admins included, deactivated users not). On the login page the number is visible without logging in and refreshes every 5 minutes; no names or other user data are shown.

## 2026-12-08
- Dashboard: **killzones** (display only, they do not change signals). A pill beside the bot status shows the running killzone and the time left, with the next one underneath. Four cards under the result cards show Asia, London, New York and London close with their hours in your own time zone, status (Active / Next / Later), countdown and progress. Hours are set in New York time in `src/lib/killzones.ts`; weekends are skipped.
- New **Midnight** look on every page (dashboard, History, Settings, Users, Activity, login): dark navy background with a slow animated glow and grid (off when the device asks for reduced motion), glass cards, DM Sans / DM Mono fonts, periwinkle accent. Visual change only: same data, controls, settings and API.
- Dashboard layout: big live price and bot status on top, the four result cards, the chart card (timeframe tabs, zones switch, signal details), then signals as a grid of cards under the chart. Chart colours follow the theme; entry is a dotted line, SL / TP are dashed.
- Footer now reads "Automated rule-based signals · not financial advice · results unproven".
- Mobile menu: the five admin links fit on phones (the menu row scrolls sideways and keeps the current page in view).

## 2026-12-07
- Multiple admins. `ADMIN_TELEGRAM_ID` is now the **Owner** (always admin, cannot be changed on the website). The Owner can **Make admin / Make viewer** on the Users page; a role change logs that user out on every device. Admins manage viewers and settings but cannot change other admins or the Owner; nobody can change their own role or status. Promoted admins are no longer reset to viewer when the server starts.
- New **Activity** page (admins): logins, users added / deleted, role / status / email changes, device logouts, and every settings change with old → new value. Searchable, filter by type, "Load older". Kept 180 days. New table `audit_log` (created automatically).
- New logo (Eros Smith shield, EsM): header, login page, browser tab icon (`app/icon.png`) and phone home-screen icon (`app/apple-icon.png`). Logo files in `public/brand/` load without login.
- Users page: "Label" is replaced by an optional **Email** (validated, stored lower-case, one email per user). Set it when adding a viewer or edit it inline (✎) for any user, the admin included. New column `users.email` (added automatically; the old `label` column is kept unused).
- Users page: search (email, @username, name, Telegram ID) and filters for role, status (active / deactivated) and devices (logged in / not logged in), with a "x of y users" count and Clear.

## 2026-12-06
- Server-side sessions (new `sessions` table, created automatically). Each login is one device; the cookie holds a random key, only its hash is stored. Stay logged in while you use the site: viewers are logged out after 30 days without a visit (90 days at most), the admin after 7 days (30 at most). Everyone logs in once more after this update.
- Log out now ends the session on the server. Deactivating a user logs them out on every device.
- Users page: a "Devices" column per user (also the admin) lists logged-in devices (e.g. "Chrome on Windows", last active) with "Log out" per device and "Log out everywhere".
- Login no longer uses the Telegram Login Widget (its phone confirmation did not arrive). New flow: "Log in with Telegram" -> the login bot opens in Telegram -> press Start -> Confirm (the code shown must match the website). The page logs in by itself once confirmed. No `/setdomain` needed.
- The login bot replies with your numeric Telegram ID when you press Start, also when you are not allowed yet (send it to the admin).
- New env var `TELEGRAM_WEBHOOK_SECRET`; register the webhook once after deploying: `node --env-file=.env scripts/set-telegram-webhook.mjs https://<your-site>`. New table `login_requests` (created automatically; one-time, 5-minute requests).

## 2026-12-05
- Login is now "Log in with Telegram" (Telegram Login Widget). The password login (`APP_PASSWORD`) is removed; everyone must sign in again.
- New `users` table (created automatically). Only Telegram ids in it, and active, can sign in. The admin is `ADMIN_TELEGRAM_ID` (env); there is no other way to become admin.
- Roles: viewers see the dashboard, history, chart and bot status; Settings and the new Users page (`/admin/users`: add a viewer by Telegram id + label, deactivate / reactivate, delete) are admin only. Role and active are re-checked in the database on every request, so a deactivation applies at once.
- Login is rate-limited (10 tries / 10 min per IP). New env vars: `TELEGRAM_LOGIN_BOT_TOKEN`, `TELEGRAM_LOGIN_BOT_NAME`, `ADMIN_TELEGRAM_ID`.

## 2026-12-02
- Settings: "Zone filter (OB / FVG)" toggle per mode (default off). New setting `zone_filter` on swing and scalping.
- Signals can carry the zone they passed (`zone_type`, `zone_low`, `zone_high`; columns added automatically, old rows stay empty). The chart draws it as a shaded band, the signal card shows it.
- Chart: active Order Blocks / FVGs are drawn as shaded bands (green bullish, red bearish, OB/FVG label on the price axis), for the mode in view. An "OB / FVG zones" switch in a legend row under the chart (away from the timeframe chips) hides/shows them and explains the colours (remembered per browser). Pushed by the bot via `/api/bot/zones`, returned with `/api/candles`; zones older than 15 min are not shown. Bands do not affect the chart's auto-scale.
- Dashboard: a selected signal can be closed (click its card again, or "✕ Close" in the detail box); this hides its Entry / SL / TP lines, marker and details. The chart keeps its timeframe; a mode tab brings back the newest signal.
- Chart: no more "Cannot update oldest data" crash when the live candle disappears or older candles arrive; the series reloads instead.
- Dashboard: the win-rate tile is removed; avg R per trade comes first, marked "before spread · unproven".

## 2026-12-01
- Settings: scalping `ALL` chip. When on, the bot checks both M15/H1 and M5/M15 (not M1/M5) with the same SL/RR/spread/ATR/cooldown; the timeframe boxes are disabled. New setting `scalping.all` (default off).


## 2026-11-23
- Session hours can run overnight (start hour > end hour). Default is now 23 -> 21 UTC = 06:00 -> 04:00 Cambodia time; the Settings page marks an end hour on the next day.
- Chart shows a countdown to the next candle for the selected timeframe (e.g. "M5 · 02:31") and the EMAs follow the live candle.
- Live chart: the forming candle and bid/ask now update about every second via a Server-Sent Events stream (`/api/live`), fed by the bot through `/api/bot/live`. Zoom, EMAs and Entry/SL/TP lines are kept.
