import { ageLabel } from "@/lib/format";
import type { StatusResponse } from "@/lib/types";

export function botState(s: StatusResponse | null): { cls: string; text: string } {
  if (!s) return { cls: "never", text: "Checking bot…" };
  if (!s.heartbeat || s.age_sec === null)
    return { cls: "never", text: "Bot never connected" };
  const { interval, in_session } = s.heartbeat;
  if (s.age_sec > interval * 2.5 + 60) // +60: the status may come from a CDN copy up to 45 s old
    return {
      cls: "offline",
      text: `Bot offline · seen ${ageLabel(s.age_sec)} ago`,
    };
  if (!in_session) return { cls: "idle", text: "Bot idle · session closed" };
  return { cls: "online", text: "Bot online" };
}

/** Status pill: green (running, slow pulse), amber (idle, no pulse), red (offline). */
export default function BotPill({ status }: { status: StatusResponse | null }) {
  const st = botState(status);
  return (
    <span className={`pill ${st.cls}`} role="status">
      <i aria-hidden="true" />
      {st.text}
    </span>
  );
}
