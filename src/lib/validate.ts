/** Optional label: null when empty, false when invalid, else trimmed text without control characters. */
export function cleanLabel(v: unknown): string | null | false {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return false;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (s.length > 60) return false;
  return s || null;
}

export function isRowId(v: string): boolean {
  return /^[1-9]\d{0,17}$/.test(v);
}
