import { fmtPrice, fmtR, fmtTime, timeAgo } from "@/lib/format";
import type { Signal } from "@/lib/types";

export const STATUS_LABEL: Record<Signal["status"], string> = {
  pending: "Waiting for entry",
  open: "Open",
  tp: "TP hit",
  sl: "SL hit",
  expired: "Expired",
};

export const MODE_LABEL: Record<Signal["mode"], string> = { swing: "Swing", scalping: "Scalping" };

/** "BUY LIMIT" while the order waits for its entry: it is not "enter now". A filled limit is a normal signal. */
export const sideLabel = (s: Pick<Signal, "side" | "status">) => (s.status === "pending" ? `${s.side} LIMIT` : s.side);

export default function SignalCard({
  s, active, onSelect,
}: { s: Signal; active: boolean; onSelect: (id: string) => void }) {
  const side = s.side.toLowerCase();
  const closed = s.r_result !== null && s.status !== "open";
  return (
    <button className={`sig ${side} ${active ? "active" : ""}`} aria-pressed={active} onClick={() => onSelect(s.id)}>
      <div className="sig-top">
        <span className={`side ${side}`}>{sideLabel(s)}</span>
        <span className={`badge ${s.mode}`}>{MODE_LABEL[s.mode]} · {s.entry_tf}</span>
        <span className={`status ${s.status}`}>{STATUS_LABEL[s.status]}</span>
      </div>
      <div className="sig-levels mono">
        <div><label>{s.status === "pending" ? "Entry (limit)" : "Entry"}</label><b>{fmtPrice(s.entry)}</b></div>
        <div><label>Stop loss</label><b className="neg">{fmtPrice(s.sl)}</b></div>
        <div><label>Take profit</label><b className="pos">{fmtPrice(s.tp)}</b></div>
      </div>
      {s.zone_type && s.zone_low !== null && s.zone_high !== null && (
        <div className="sig-zone mono">
          Zone: {s.side === "BUY" ? "bullish" : "bearish"} {s.zone_type} {fmtPrice(s.zone_low)} to {fmtPrice(s.zone_high)}
        </div>
      )}
      {s.description && <div className="sig-zone sig-why mono">{s.description}</div>}
      <div className="sig-foot">
        <span>{timeAgo(s.created_at)} · R:R 1:{s.rr}</span>
        {s.status === "pending" && s.valid_until && <span>Valid until {fmtTime(s.valid_until)}</span>}
        {closed && (
          <span className={`r mono ${(s.r_result as number) > 0 ? "pos" : (s.r_result as number) < 0 ? "neg" : ""}`}>
            {fmtR(s.r_result)}
          </span>
        )}
      </div>
    </button>
  );
}
