# Changelog

## 2026-12-01
- Settings: scalping `ALL` chip. When on, the bot checks both M15/H1 and M5/M15 (not M1/M5) with the same SL/RR/spread/ATR/cooldown; the timeframe boxes are disabled. New setting `scalping.all` (default off).


## 2026-11-23
- Session hours can run overnight (start hour > end hour). Default is now 23 -> 21 UTC = 06:00 -> 04:00 Cambodia time; the Settings page marks an end hour on the next day.
- Chart shows a countdown to the next candle for the selected timeframe (e.g. "M5 · 02:31") and the EMAs follow the live candle.
- Live chart: the forming candle and bid/ask now update about every second via a Server-Sent Events stream (`/api/live`), fed by the bot through `/api/bot/live`. Zoom, EMAs and Entry/SL/TP lines are kept.
