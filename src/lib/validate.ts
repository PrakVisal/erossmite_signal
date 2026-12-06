const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Optional email: null when empty, false when invalid, else trimmed + lower-case. */
export function cleanEmail(v: unknown): string | null | false {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return false;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (s.length > 254 || !EMAIL_RE.test(s)) return false;
  return s;
}

export function isRowId(v: string): boolean {
  return /^[1-9]\d{0,17}$/.test(v);
}
