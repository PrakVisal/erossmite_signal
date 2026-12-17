"use client";

import { useEffect, useState } from "react";
import { usePoll } from "@/hooks/usePoll";
import { ageLabel } from "@/lib/format";
import { isNext, newsDay, newsTime, newsToday, type Impact, type NewsEvent, type NewsResponse } from "@/lib/news";

const STALE_SEC = 6 * 3600; // say how old the news is
const MAX_SEC = 24 * 3600;

function ImpactBars({ impact }: { impact: Impact }) {
  const label = impact === "Holiday" ? "Holiday" : `${impact} impact`;
  return <span className={`impact ${impact.toLowerCase()}`} role="img" aria-label={label} title={label}><i /><i /><i /></span>;
}

function Values({ e }: { e: NewsEvent }) {
  if (e.forecast || e.previous) {
    return (
      <span className="news-values mono">
        <span>Forecast <b>{e.forecast || "–"}</b></span>
        <span>Previous {e.previous || "–"}</span>
      </span>
    );
  }
  return <span className="news-values mono">{/speaks|testif|press conference/i.test(e.title) ? "Speech" : ""}</span>;
}

/** Today's USD news (UTC+7). Past ones fade, the next medium / high one is highlighted. Display only. */
export default function NewsCard() {
  const { data, error } = usePoll<NewsResponse>("/api/news", 15 * 60_000, { keep: true });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // too old to say "no news today": the feed was down for a day
  const events = data?.events && (data.age_sec ?? 0) < MAX_SEC ? data.events : null;
  const { today, nextAt, later } = newsToday(events ?? [], now);

  return (
    <section className="panel news-card" aria-label="USD news today">
      <div className="panel-head">
        <h2>USD news today</h2>
        <span className="muted small">{events ? `${newsDay(now)} · ` : ""}UTC+7</span>
      </div>
      {!events && <p className="muted">{data || error ? "News is not available right now." : "Loading…"}</p>}
      {events && today.length === 0 && <p className="muted">No USD news today.</p>}
      {today.length > 0 && (
        <ul className="news-list">
          {today.map((e) => {
            const next = isNext(e, nextAt);
            const past = e.impact !== "Holiday" && e.at <= now;
            return (
              <li key={`${e.at}-${e.title}`} className={next ? "next" : past ? "past" : ""}>
                <span className="mono">{e.impact === "Holiday" ? "All day" : newsTime(e.at)}</span>
                <ImpactBars impact={e.impact} />
                <span>{e.title}{next && <span className="news-next">Next</span>}</span>
                <Values e={e} />
              </li>
            );
          })}
        </ul>
      )}
      {events && (
        <p className="muted small news-foot">
          {later ? `After today: ${newsDay(later.at)} ${newsTime(later.at)}, ${later.title}. ` : "No more USD news this week. "}
          Source: Forex Factory{data?.age_sec != null && data.age_sec > STALE_SEC ? `, updated ${ageLabel(data.age_sec)} ago` : ""}.
        </p>
      )}
    </section>
  );
}
