/** Page numbers to show: all when few, else first, last and the pages around the current one (0 = gap). */
function pageList(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const from = Math.max(2, Math.min(page - 1, pages - 3));
  const to = Math.min(pages - 1, from + 2);
  const out = [1];
  if (from > 2) out.push(0);
  for (let p = from; p <= to; p++) out.push(p);
  if (to < pages - 1) out.push(0);
  out.push(pages);
  return out;
}

/** Previous / page numbers / Next. Renders nothing when there is only one page. */
export default function Pager({ page, pages, onPage, label }: { page: number; pages: number; onPage: (p: number) => void; label: string }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={label}>
      <button className="pg wide" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
        ‹ <span>Prev</span>
      </button>
      <div className="pager-nums">
        {pageList(page, pages).map((p, i) =>
          p === 0 ? (
            <span key={`gap${i}`} className="pg-gap" aria-hidden="true">…</span>
          ) : (
            <button
              key={p}
              className={`pg${p === page ? " active" : ""}`}
              onClick={() => onPage(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? "page" : undefined}
            >
              {p}
            </button>
          ),
        )}
      </div>
      <span className="pager-text mono">
        {page} / {pages}
      </span>
      <button className="pg wide" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">
        <span>Next</span> ›
      </button>
    </nav>
  );
}
