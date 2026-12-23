export function factorial(n: number): number {
  if (n <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

export function solveNlogN(refN: number, mult: number): number {
  const target = refN * Math.log2(refN) * mult;
  let lo = refN;
  let hi = refN * mult + 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (mid * Math.log2(Math.max(mid, 1)) < target) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function solveFactorial(refN: number, mult: number): number | null {
  const target = factorial(refN) * mult;
  if (!isFinite(target)) return null;
  let n = refN;
  while (factorial(n + 1) <= target) n++;
  return n;
}

export function formatN(n: number | null, decimals = 0): string {
  if (n === null) return "overflow";
  if (!isFinite(n)) return "∞";
  const v = Math.round(n);
  if (v >= 1e15) return `10^${Math.floor(Math.log10(v))}`;
  if (v >= 1e12) return `${(v / 1e12).toFixed(1)}T`;
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(decimals)}k`;
  return String(v);
}

export function formatOps(y: number): string {
  if (!isFinite(y)) return "∞";
  if (y >= 1e15) return `10^${Math.floor(Math.log10(y))}`;
  if (y >= 1e12) return `${(y / 1e12).toFixed(1)}T`;
  if (y >= 1e9) return `${(y / 1e9).toFixed(1)}B`;
  if (y >= 1e6) return `${(y / 1e6).toFixed(1)}M`;
  if (y >= 1e3) return `${(y / 1e3).toFixed(1)}k`;
  return String(Math.round(y));
}

/**
 * A log axis from 10^0 up to at least `maxValue`, with a line every `step` powers of ten and
 * at most six lines in total.
 */
export function logAxis(maxValue: number): { top: number; step: number; ticks: number[] } {
  const powers = Math.max(1, Math.ceil(Math.log10(Math.max(maxValue, 1))));
  const step = Math.ceil(powers / 5);
  const count = Math.ceil(powers / step);
  return { top: count * step, step, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}
