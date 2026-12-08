import { COMMUNITY, type CommunityLink } from "@/lib/community";

const ICON: Record<CommunityLink["id"], string> = {
  telegram:
    "M21.4 3.6 2.9 10.7c-.9.35-.88 1.1-.1 1.34l4.7 1.47 1.8 5.6c.22.6.4.83.8.83.38 0 .55-.18.77-.4l2.3-2.23 4.7 3.47c.86.48 1.48.23 1.7-.8l3.1-14.6c.3-1.27-.48-1.85-1.27-1.78zM9.6 13.9l8-5.05c.38-.23.72-.1.44.15l-6.6 6-.26 3.5z",
  facebook:
    "M13.6 21.5v-8h2.7l.4-3.1h-3.1V8.4c0-.9.25-1.5 1.55-1.5h1.65V4.1c-.3-.04-1.27-.12-2.4-.12-2.4 0-4 1.45-4 4.1v2.3H7.7v3.1h2.7v8z",
  tiktok:
    "M16.2 2.5c.3 2.3 1.6 3.7 3.8 3.85v3.1c-1.3.1-2.5-.3-3.8-1.1v6.2c0 7.2-8.6 8.6-11.1 3.6-1.6-3.2-.6-8 4.9-8.2v3.3c-.4.07-.85.17-1.25.3-1.2.4-1.9 1.2-1.7 2.6.37 2.6 5.2 3.4 4.8-1.7V2.5z",
};

function Icon({ id }: { id: CommunityLink["id"] }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d={ICON[id]} />
    </svg>
  );
}

/** Login page: three small buttons under the login button. */
export function CommunityButtons() {
  return (
    <div className="soc">
      <div className="soc-title">ErosSmite Community</div>
      <div className="soc-btns">
        {COMMUNITY.map((c) => (
          <a key={c.id} className={`soc-btn soc-${c.id}`} href={c.href} target="_blank" rel="noopener noreferrer" aria-label={`${c.title} (opens in a new tab)`}>
            <Icon id={c.id} />
            {c.short}
          </a>
        ))}
      </div>
    </div>
  );
}

/** Dashboard: a card with one tile per channel. */
export function CommunityCard() {
  return (
    <section className="panel comm" aria-label="ErosSmite Community">
      <div className="comm-head">
        <h2>ErosSmite Community</h2>
        <span className="muted small">Join the group, follow the page</span>
      </div>
      <div className="comm-grid">
        {COMMUNITY.map((c) => (
          <a key={c.id} className={`comm-tile soc-${c.id}`} href={c.href} target="_blank" rel="noopener noreferrer" aria-label={`${c.title} (opens in a new tab)`}>
            <span className="comm-ic"><Icon id={c.id} /></span>
            <span className="comm-text">
              <b>{c.title}</b>
              <small>{c.note}</small>
            </span>
            <span className="comm-go" aria-hidden="true">↗</span>
          </a>
        ))}
      </div>
    </section>
  );
}
