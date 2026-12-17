"use client";

import { useCallback, useEffect, useState } from "react";
import { MODE_LABEL } from "@/components/SignalCard";
import { useLiveStream } from "@/hooks/useLiveStream";
import { fmtPrice, fmtR, fmtTime } from "@/lib/format";
import {
  checkLevels, checkLimit, cleanDescription, defaultValid, MANUAL, previewMessage, round2, VALID_MIN, validUntil, type Side,
} from "@/lib/manual";
import { goLogin } from "@/lib/session-client";
import type { ManualRow, ManualStatus, Mode, OrderType } from "@/lib/types";

interface Info {
  signals: ManualRow[];
  left: number; // signals this admin may still send this hour
  pairs: Record<Mode, string>;
  telegram: boolean;
  session_end_utc: number;
  ready: boolean; // connection to the bot is set up
}
interface BotResult { status: string; reason?: string; entry?: number; telegram?: string }
type Msg = { kind: "ok" | "err" | "warn"; text: string } | null;

const STATUS: Record<ManualStatus, string> = {
  queued: "Queued", rejected: "Refused", queue_expired: "Not picked up",
  pending: "Waiting for entry", not_filled: "Not filled", cancelled: "Cancelled",
  open: "Open", tp: "TP hit", sl: "SL hit", expired: "Expired",
};
const RR_HELP = [1, 1.5, 2, 3];
const STALE_MS = 10_000;

async function api<T>(init?: RequestInit, path = ""): Promise<T> {
  const r = await fetch(`/api/admin/manual${path}`, { cache: "no-store", ...init });
  if (r.status === 401) {
    goLogin();
    throw new Error("Signed out");
  }
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!r.ok || !j) throw new Error(j?.error ?? `HTTP ${r.status}`);
  return j;
}

/** Hands the signed signal to the bot. Tried twice: the bot handles each signal only once. Null = not reachable. */
async function deliver(url: string, token: string): Promise<BotResult | null> {
  for (let i = 0; i < 2; i++) {
    try {
      // text/plain: no CORS preflight needed
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: token });
      const j = (await r.json().catch(() => null)) as BotResult | null;
      if (j?.status) return j;
    } catch {
      /* tunnel or bot not reachable */
    }
    if (i === 0) await new Promise((done) => setTimeout(done, 2000));
  }
  return null;
}

function resultMsg(r: BotResult | null): Msg {
  if (!r) return { kind: "err", text: "The bot could not be reached. If it does not pick the signal up within 3 minutes, nothing is sent. Check the list below." };
  if (r.status === "rejected") return { kind: "err", text: `Not sent: ${r.reason ?? "refused by the bot"}.` };
  if (r.status === "queued") return { kind: "warn", text: "The bot has the signal but has not answered yet. Refresh the list in a moment." };
  if (r.status !== "open" && r.status !== "pending") return { kind: "warn", text: `Result unknown: ${r.reason ?? "no details"}. Check the list below before sending again.` };
  const at = r.status === "pending" ? `Waiting for the price to reach ${fmtPrice(r.entry)}` : `Entry ${fmtPrice(r.entry)}`;
  if (r.telegram === "sent") return { kind: "ok", text: `Sent to subscribers. ${at}.` };
  if (r.telegram === "off") return { kind: "warn", text: `Live on the dashboard, but not in Telegram (alerts are switched off in Settings). ${at}.` };
  return { kind: "err", text: `Live on the dashboard, but the Telegram message FAILED. ${at}. See the bot log.` };
}

const validLabel = (min: number, endUtc: number | undefined) =>
  min === 30 ? "30 min" : min ? `${min / 60} h`
  : endUtc === undefined ? "End of day"
  : `End of day (${new Date(validUntil(0, endUtc)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })})`;

export default function ManualPage() {
  const [info, setInfo] = useState<Info | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [side, setSide] = useState<Side>("BUY");
  const [mode, setMode] = useState<Mode>("scalping");
  const [order, setOrder] = useState<OrderType>("market");
  const [entryTxt, setEntry] = useState("");
  const [validPick, setValid] = useState<number | null>(null); // null = the default of the type
  const [slTxt, setSl] = useState("");
  const [tpTxt, setTp] = useState("");
  const [description, setDescription] = useState("");
  const [key, setKey] = useState<string | null>(null); // set while the confirm step is open; one key = one signal
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const stream = useLiveStream();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000); // notices a stream that stopped
    return () => clearInterval(t);
  }, []);
  const tick = stream && now - stream.at < STALE_MS ? stream.tick : null;
  const price = (side === "BUY" ? tick?.ask : tick?.bid) ?? null;
  const limit = order === "limit";
  const valid = validPick ?? defaultValid(mode);
  const typed = round2(parseFloat(entryTxt));
  const entry = limit ? (Number.isFinite(typed) ? typed : null) : price === null ? null : round2(price);
  const place = limit && price !== null && entry !== null ? checkLimit(side, round2(price), entry) : null;
  const badPlace = place && "error" in place ? place.error : null;

  const load = useCallback(async () => {
    try {
      setInfo(await api<Info>());
    } catch (e) {
      setMsg({ kind: "err", text: `Can’t load manual signals: ${e instanceof Error ? e.message : "error"}` });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const sl = round2(parseFloat(slTxt));
  const tp = round2(parseFloat(tpTxt));
  const filled = Number.isFinite(sl) && Number.isFinite(tp);
  const levels = entry !== null && filled ? checkLevels(side, entry, sl, tp) : null;
  const rr = levels && "rr" in levels ? levels.rr : null;
  const ready = !!info?.ready && info.left > 0 && price !== null && rr !== null && !badPlace;

  /** Any change of the signal closes the confirm step, so what was confirmed is what is sent. */
  function change(fn: () => void) {
    fn();
    setKey(null);
    setMsg(null);
  }

  function tpFromRR(x: number) {
    if (entry === null || !Number.isFinite(sl)) return;
    change(() => setTp(round2(entry + x * (entry - sl)).toFixed(2)));
  }

  async function send() {
    if (!key || price === null || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const j = await api<{ url: string; token: string }>({
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode, side, order_type: order, price: round2(price), sl, tp, description: cleanDescription(description), key,
          ...(limit ? { entry, valid_min: valid } : {}),
        }),
      });
      const result = await deliver(j.url, j.token);
      setMsg(resultMsg(result));
      if (result?.status === "open" || result?.status === "pending") {
        setEntry("");
        setSl("");
        setTp("");
        setDescription("");
      }
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Request failed" });
    }
    setKey(null);
    setBusy(false);
    await load();
  }

  async function cancel(s: ManualRow) {
    if (busy || !window.confirm(`Cancel this ${s.side} LIMIT at ${fmtPrice(s.entry)}? Subscribers are told it was cancelled.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      const j = await api<{ cancelled: boolean; url: string; token: string }>({
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id }),
      }, "/cancel");
      const r = j.cancelled ? { status: "cancelled" } : await deliver(j.url, j.token);
      setMsg(
        r?.status === "cancelled" ? { kind: "ok", text: "Cancelled." }
        : r?.status === "rejected" ? { kind: "warn", text: `Not cancelled: ${(r as BotResult).reason ?? "refused by the bot"}.` }
        : { kind: "err", text: "The bot did not confirm the cancel, so the order may still be live. Refresh the list and try again." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Request failed" });
    }
    setBusy(false);
    await load();
  }

  return (
    <>
      <div className="toolbar">
        <div>
          <h1 className="h1">Send a signal</h1>
          <p className="muted small">
            Market (enter now) or limit (enter when the price comes back), sent to every subscriber.
            A signal only: nothing is ordered in MT5.
          </p>
        </div>
        <button className="btn ghost" disabled={busy} onClick={load}>Refresh</button>
      </div>

      {msg && <div className={`banner ${msg.kind}`} role="status">{msg.text}</div>}
      {info && !info.ready && <div className="banner warn">The connection to the bot is not set up on the website, so signals can’t be sent.</div>}
      {info?.ready && !tick && (
        <div className="banner warn">No live price. The market is closed, or the bot is offline. Signals can’t be sent now.</div>
      )}
      {info && info.left === 0 && <div className="banner warn">You have sent {MANUAL.perHour} signals in the last hour, which is the limit.</div>}

      <div className="cards-2">
        <section className="panel manual-form">
          <div className="chips" role="group" aria-label="Order">
            {(["market", "limit"] as const).map((v) => (
              <button key={v} type="button" className={`chip ${order === v ? "active" : ""}`} aria-pressed={order === v}
                disabled={busy} onClick={() => change(() => setOrder(v))}>{v === "market" ? "Market" : "Limit"}</button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Side">
            {(["BUY", "SELL"] as const).map((v) => (
              <button key={v} type="button" className={`chip ${side === v ? "active" : ""}`} aria-pressed={side === v}
                disabled={busy} onClick={() => change(() => setSide(v))}>{v}</button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Type">
            {(["scalping", "swing"] as const).map((v) => (
              <button key={v} type="button" className={`chip ${mode === v ? "active" : ""}`} aria-pressed={mode === v}
                disabled={busy} onClick={() => change(() => setMode(v))}>{MODE_LABEL[v]}</button>
            ))}
          </div>
          <div>
            <span className="field-label">{limit ? "Live price" : "Entry"} ({side === "BUY" ? "ask" : "bid"})</span>
            <div className="mono">{fmtPrice(price)}</div>
          </div>
          {limit && (
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Entry (limit)</span>
                <input type="number" inputMode="decimal" step="0.01" min="0" value={entryTxt} disabled={busy}
                  onChange={(e) => change(() => setEntry(e.target.value))} />
                <span className="field-hint">
                  {place && "dist" in place ? `${place.dist.toFixed(2)} ${side === "BUY" ? "below" : "above"} the live price`
                    : `${MANUAL.minDist.toFixed(2)} to ${MANUAL.maxDist.toFixed(2)} ${side === "BUY" ? "below" : "above"} the live price`}
                </span>
              </label>
              <label className="field">
                <span className="field-label">Valid for</span>
                <select className="select" value={valid} disabled={busy} onChange={(e) => change(() => setValid(Number(e.target.value)))}>
                  {VALID_MIN.map((m) => <option key={m} value={m}>{validLabel(m, info?.session_end_utc)}</option>)}
                </select>
                <span className="field-hint">Ends at the weekend close at the latest.</span>
              </label>
            </div>
          )}
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Stop loss</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={slTxt} disabled={busy}
                onChange={(e) => change(() => setSl(e.target.value))} />
            </label>
            <label className="field">
              <span className="field-label">Take profit</span>
              <input type="number" inputMode="decimal" step="0.01" min="0" value={tpTxt} disabled={busy}
                onChange={(e) => change(() => setTp(e.target.value))} />
            </label>
          </div>
          <div className="chips" role="group" aria-label="Set take profit from reward to risk">
            {RR_HELP.map((x) => (
              <button key={x} type="button" className="chip" disabled={busy || entry === null || !Number.isFinite(sl)}
                onClick={() => tpFromRR(x)}>TP at 1:{x}</button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Description (optional)</span>
            <input type="text" maxLength={MANUAL.descriptionMax} value={description} disabled={busy}
              placeholder="e.g. Zone: bullish order block 3740 to 3745"
              onChange={(e) => change(() => setDescription(e.target.value))} />
            <span className="field-hint">The confirmation for this signal, shown as you type it in Telegram and on the website, like the bot’s zone line.</span>
          </label>
        </section>

        <section className="panel manual-form">
          <div>
            <h2>Message preview</h2>
            <p className="muted small">
              {limit ? "“Valid until” and “Now” are set at the moment the bot sends it." : "The entry is the live price at the moment the bot sends it."}
            </p>
          </div>
          {price !== null && entry !== null && filled ? (
            <pre className="msg-preview">
              {previewMessage({
                mode, side, symbol: tick?.symbol ?? "XAUUSD", entry, sl, tp, pair: info?.pairs[mode] ?? "…",
                description: cleanDescription(description),
                limit: limit ? { rr: rr ?? 0, until: validUntil(valid, info?.session_end_utc ?? 21, now), now: round2(price) } : undefined,
              })}
            </pre>
          ) : (
            <p className="muted">Enter {limit ? "the entry, stop loss and take profit" : "the stop loss and take profit"} to see the message.</p>
          )}
          {rr !== null && <p>Reward to risk: <b className="mono">1:{rr}</b></p>}
          {badPlace && <p className="err-text">{badPlace}.</p>}
          {levels && "error" in levels && <p className="err-text">{levels.error}.</p>}
          {info && !info.telegram && <p className="muted small">Telegram alerts are off in Settings: it will only show on the dashboard.</p>}

          {key === null ? (
            <button type="button" className="btn primary" disabled={!ready || busy}
              onClick={() => { setMsg(null); setKey(crypto.randomUUID()); }}>Review</button>
          ) : (
            <>
              <p>
                {limit
                  ? `Send this ${side} LIMIT to all subscribers? It can’t be edited, but you can cancel it until the entry is reached.`
                  : `Send this ${side} to all subscribers? It can’t be edited or taken back. The bot refuses it if the price moves more than ${MANUAL.maxMove.toFixed(2)} before it is sent.`}
              </p>
              <div className="chips">
                <button type="button" className="btn primary" disabled={!ready || busy} onClick={send}>
                  {busy ? "Sending…" : "Send to subscribers"}
                </button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setKey(null)}>Back</button>
              </div>
            </>
          )}
          {info && <p className="muted small">{info.left} of {MANUAL.perHour} left this hour.</p>}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><h2>Manual signals</h2></div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Sent</th><th>By</th><th>Signal</th><th className="num">Entry</th><th className="num">SL</th>
                <th className="num">TP</th><th>Status</th><th className="num">Result</th><th>Description</th><th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {info?.signals.map((s) => (
                <tr key={s.id}>
                  <td className="muted">{fmtTime(s.created_at)}</td>
                  <td>{s.sent_by ?? "—"}</td>
                  <td><span className={`side ${s.side.toLowerCase()}`}>{s.side}{s.order_type === "limit" ? " LIMIT" : ""}</span> {MODE_LABEL[s.mode]} · {s.entry_tf}</td>
                  <td className="num mono">{fmtPrice(s.entry)}</td>
                  <td className="num mono">{fmtPrice(s.sl)}</td>
                  <td className="num mono">{fmtPrice(s.tp)}</td>
                  <td>
                    <span className={`status ${s.status}`}>{STATUS[s.status]}</span>
                    {s.status === "pending" && s.valid_until && <span className="muted small"> until {fmtTime(s.valid_until)}</span>}
                    {s.reason && <span className="muted small"> {s.reason}</span>}
                  </td>
                  <td className="num mono">{fmtR(s.r_result)}</td>
                  <td className="detail-cell">{s.description ?? ""}</td>
                  <td>
                    {(s.status === "pending" || s.status === "queued") && (
                      <button type="button" className="btn danger sm" disabled={busy} onClick={() => cancel(s)}>Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
              {info?.signals.length === 0 && <tr><td colSpan={10} className="empty-cell">No manual signals yet.</td></tr>}
              {!info && <tr><td colSpan={10} className="empty-cell">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
