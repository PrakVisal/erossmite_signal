// Pure indicator math (client-safe). Matches the Python bot (pandas ewm, adjust=False).

/** EMA: `ewm(span=n, adjust=False)`. */
export function ema(values: number[], n: number): number[] {
  const k = 2 / (n + 1);
  const out: number[] = [];
  let prev: number | null = null;
  for (const v of values) {
    prev = prev === null ? v : v * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

