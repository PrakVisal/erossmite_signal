# UI redesign: "Midnight" (handoff for Claude Code)

Read `HANDOFF.md`, `README.md` and `TODO.md` first. This file is a visual and layout spec only.

## Goal
Restyle the existing Next.js frontend (`frontend/`) to the "Midnight" design the owner chose (2026-12-08). It is a re-skin and re-layout. Do NOT change behaviour, data, API routes, settings logic, or add features.

## Source of truth
- Design canvas: https://claude.ai/artifact/FVTx28uxGkdSeGFxhuK2D7 , artboard "04 · Midnight" (file `D04-Midnight.dc.html`). Open it if you can; this document repeats everything you need.
- The mock draws a FAKE candlestick chart as inline SVG and uses four sample signals. Do not copy that chart code. Keep the real chart (lightweight-charts v4) and the real data. Only copy colours, spacing, type, layout and the background animation.

## Rules (keep)
- One global admin setting for everyone. No per-user preferences, no new settings.
- Keep the honest wording: "before spread · unproven" on the average card and the footer "Automated rule-based signals · not financial advice · results unproven". Do not add win-rate claims anywhere.
- Keep every existing control: mode filter (All / Swing / Scalping), Sound on/off, timeframe M1 M5 M15 H1, OB / FVG zones toggle, selected-signal detail with Close, Log out, nav (Dashboard, History, Settings, Users, Activity). Admin-only pages stay admin-only.
- No secrets in Git. Ask before anything that costs money.

## Design tokens
Colours:
- Page background `#0A0D16`. Chart plot background `#080A12`. Chart grid `#141A2B`.
- Text `#E9ECF6`. Muted text `#A3ABC2`. Chart axis text `#8890A8` (11px minimum).
- Glass surface (cards, nav pill, segmented controls): background `rgba(255,255,255,.04)`, border `1px solid rgba(255,255,255,.09)`. Segmented track `rgba(255,255,255,.05)`.
- Accent (indigo) `#8EA2FF`; accent text on dark `#C3CCFF`; active chip fill `rgba(142,162,255,.18)` to `.20`.
- Buy/profit green `#4ADE80` (chip fill `rgba(74,222,128,.14)`). Sell/loss red `#FB7185` (text on cards `#FDA4AF`, chip fill `rgba(251,113,133,.14)`). Warning amber `#FBBF24` (text `#FCD34D`, pill fill `rgba(251,191,36,.12)`, border `rgba(251,191,36,.35)`).
- Outline button border `rgba(255,255,255,.16)`.
Type (self-host with `next/font/google`, no CDN link): DM Sans 400/500/600/700 for text, DM Mono 400/500 for every number and price.
- Big price 56px/1.05 DM Mono 500, letter-spacing -0.02em. KPI value 28px DM Mono 500. Section titles 18 to 20px DM Sans 700. Labels 11 to 13px, weight 600.
Shape: cards radius 16px, chart card radius 20px, pills and chips radius 999px, chart plot radius 12px. Card padding 18 to 22px. Grid gaps 14px (cards) and 24px (sections).
Container: max width 1120px, centred, 32px side padding.

## Page layout (Dashboard), top to bottom
1. Header: brand mark (26px ring icon, stroke `#8EA2FF`) and "ErosSmite Signals" bold 17px on the left; nav pill in the centre; "Log out" outline pill on the right. The nav pill is a glass pill with 4px padding; the active item has the indigo chip fill and `#C3CCFF` text, others `#A3ABC2`. Wrap on narrow screens.
2. Price row: left, small label "XAUUSD · GOLD" (13px, 600, letter-spacing .08em, muted) above the big live price. Right, the bot status pill and under it "Updated 40h ago · chart time is broker server time" (12px muted). Use the live values.
3. KPI row: four glass cards, `grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))`: Avg per trade (sub "before spread · unproven"), Total result (green when positive, red when negative; sub "N closed"), Open now (sub "tracking"), Last 24h (sub "signals").
4. Chart card (glass, radius 20, padding 22): title "SYMBOL · TF" left and the timeframe segmented control right (active = indigo chip). Plot area below. Time labels row under the plot. Under that: the OB / FVG zones switch (44x24, accent fill when on), the text "OB / FVG zones", the existing "waiting for the bot" status text, and the legend (bullish green square, "bearish · display only" red square).
5. Selected signal detail: keep the existing detail strip (BUY chip, mode chip, "M5 entry · M15 trend", Close button) inside the chart card, separated by a 1px `rgba(255,255,255,.09)` rule.
6. Signals section: header row with "Signals" 20px and "N shown" muted on the left; mode filter segmented control and Sound button on the right. Below, the signal cards in `grid-template-columns: repeat(auto-fit, minmax(240px, 1fr))` (four across on desktop). The signals list sits UNDER the chart on full width (not in a side column).
7. Footer line, centred, 12px `#8890A8`: the disclaimer above.

## Signal card
Glass card, padding 18, radius 16. Row 1: BUY/SELL chip (green or red fill and text), mode chip "Scalping · M5" (indigo chip), and on the right the result chip: "TP hit" green, "SL hit" red, "Open" or "Pending" use the muted/indigo style. Row 2: three columns Entry / Stop loss / Take profit, label 11px muted, value 15px DM Mono (Stop loss in red `#FB7185`, Take profit in green `#4ADE80`). Optional row: the zone text (e.g. `Zone: bullish OB 3640.13 to 3645.95`) in 12px DM Mono `#C3CCFF`, only when present. Last row: "3d ago · R:R 1:1.5" on the left, the R result on the right (14px DM Mono, green or red). A clickable card selects the signal for the chart exactly as today; give it a visible focus state and a selected state (border `rgba(142,162,255,.6)`).

## Status pill states
Idle/closed (as in the mock): amber pill, text "Bot idle · session closed". Running: same pill shape in green (`rgba(74,222,128,.12)` fill, `rgba(74,222,128,.35)` border, `#4ADE80` text), text from the existing status. Stale or offline: red. Do NOT pulse or animate the dot when the bot is idle (a pulse would suggest it is running). A slow pulse is allowed only in the running state.

## Chart mapping (lightweight-charts v4)
- Layout background transparent over the `#080A12` plot; text `#8890A8`; grid lines `#141A2B` (horizontal and vertical).
- Candles: up `#4ADE80`, down `#FB7185` (body, border and wick the same colour). Crosshair muted.
- EMA lines 1.6px: fast `#FCD34D`, slow `#8EA2FF`.
- Selected signal price lines: TP `#4ADE80` dashed, Entry `#E9ECF6` dotted, SL `#FB7185` dashed, with axis labels as in the mock (TP/ENTRY/SL tags, 11px DM Mono, dark text on the line colour).
- Selected signal zone: a band filled `#8EA2FF` at 16 percent opacity with an axis tag "OB 3645.95" (zone top) in `#8EA2FF`.
- OB / FVG zones toggle (all zones, display only): bullish zones `#4ADE80` at about 14 percent opacity, bearish `#FB7185` at about 14 percent. Keep how zones are fetched and drawn today; only change colours.
- Keep chart time as broker server time and the existing "Updated Nh ago" text.

## Animated background (pure CSS, no JS)
One decorative layer behind the whole page, `aria-hidden`, `pointer-events: none`.
- Page root: `position: relative; isolation: isolate; overflow: hidden`. The layer is `position: absolute; inset: 0; z-index: -1; overflow: hidden`. (In Next.js: a `<Background/>` component in the app layout; the page content sits above it. On long pages make the layer `position: fixed; inset: 0` so it covers the viewport.)
- Glow 1: a 720px circle, `radial-gradient(circle, rgba(142,162,255,.18) 0%, transparent 65%)`, `filter: blur(40px)`, placed at left -160px / top -200px. Animation 26s ease-in-out infinite alternate: translate(240px, 180px) and scale 1.15.
- Glow 2: a 720px circle, `radial-gradient(circle, rgba(103,232,249,.10) 0%, transparent 65%)`, blur 40px, right -180px / top 260px. Animation 32s ease-in-out infinite alternate: translate(-220px, -140px) and scale 1.12.
- Grid: an inset -60px layer with two 1px line gradients (`rgba(255,255,255,.03)`), `background-size: 56px 56px`, animation 40s linear infinite moving `background-position` by exactly 56px 56px (seamless loop), masked with `radial-gradient(ellipse at 50% 15%, #000 15%, transparent 72%)` so it fades toward the bottom.
- `will-change: transform` on the glows only. Under 640px wide make the glows 420px and halve the travel distance.
- `@media (prefers-reduced-motion: reduce)`: turn all three animations off (static background stays).
- Cards stay glass-solid enough that text never sits on a moving bright area: do not raise the glow opacity.

## Other pages (same shell, no behaviour change)
Apply the same header, background, container, glass cards, chips, segmented controls and buttons to History, Settings, Users (admin), Activity and the login page. Settings: inputs and selects get a glass background, 1px border `rgba(255,255,255,.16)`, radius 12px, focus ring below; the "ALL" scalping chip and the zone_filter toggles use the indigo active style. Tables (History, Users, Activity): glass card, header row 11px uppercase muted, row dividers `rgba(255,255,255,.07)`, numbers in DM Mono, minimum row height 44px.

## Responsive and accessibility
- Desktop target 1280 wide (design width). It must also work from 360px: nav wraps or scrolls, price row stacks, KPI cards become 2 per row then 1, signal cards 1 per row.
- Touch targets at least 44px high on mobile (the desktop mock buttons are smaller).
- Real `<button>`, `<a>`, labels. Keep `aria-pressed` on segmented buttons, `role="switch"` plus `aria-checked` on the zones toggle, `aria-current="page"` on the active nav item, `aria-label` on icon-only buttons, and a text alternative for the chart.
- Focus-visible ring on every interactive element: `outline: 2px solid #8EA2FF; outline-offset: 2px`.
- Contrast: body and labels `#E9ECF6` and `#A3ABC2` on `#0A0D16` pass; do not go darker than `#8890A8` for any text. Do not rely on red/green alone: signal result chips always carry the words "TP hit" or "SL hit" and a sign on the R value.

## Implementation notes
- Keep the current component structure and data flow; move the visual values into design tokens (CSS variables or the Tailwind theme if the project uses it) so the palette lives in one place.
- Do not add a UI library. Do not change `lib/` logic.
- Replace hard-coded colours in the chart code with the tokens above.

## Acceptance checks
- Dashboard at 1280 and 390 wide matches the layout above with live data; no horizontal scroll at 360.
- With the bot idle and the market closed the page still looks right (empty signal list, "Updated Nh ago").
- The background animates smoothly; with "reduce motion" on, nothing moves.
- Keyboard: Tab reaches every control with a visible focus ring; the OB / FVG switch toggles with Space.
- `npx tsc --noEmit` and the existing build pass; no new dependencies except `next/font` fonts; no secrets or `.env` committed.
- Show the diff and screenshots of Dashboard (desktop and mobile), Settings and History.

## Out of scope
Telegram login work (TODO Phase 2), the zone filter work (TODO Phase 1c), deployment, and any new feature. If a page needs a layout that is not described here, follow the same tokens and ask the owner.
