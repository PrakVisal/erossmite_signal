/** "128 members" with a small people icon. Renders nothing when the count is unknown. */
export default function MemberCount({ count, className, suffix }: { count: number | null; className: string; suffix?: string }) {
  if (count === null || count < 1) return null;
  return (
    <span className={className} title="People with access to this dashboard">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.900 1.900 6.500 5.500" />
        <path d="M16 4.800a3.500 3.500 0 0 1 0 6.400M18.500 14.800c1.700.800 2.700 2.500 3 5.200" />
      </svg>
      <b className="mono">{count}</b> {count === 1 ? "member" : "members"}
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}
