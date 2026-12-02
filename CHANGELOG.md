# Changelog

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
