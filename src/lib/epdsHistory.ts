// The EPDS mood screener's history on the device (synced to the account in
// lib/account-data.ts), read by the postpartum page so a screener she
// filled in counts as her mood check-in.

export const EPDS_HISTORY_KEY = (userId: string) => `womanie_epds_history_${userId}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The newest 'YYYY-MM-DD' date in the stored EPDS history, or null. */
export function latestEpdsDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const days = parsed
      .map(r => (r && typeof r === 'object' ? String((r as { date?: unknown }).date ?? '').slice(0, 10) : ''))
      .filter(d => DAY.test(d))
      .sort();
    return days.length ? days[days.length - 1] : null;
  } catch {
    return null;
  }
}

/** The later of two 'YYYY-MM-DD' dates (either may be missing). */
export function laterDay(a: string | null | undefined, b: string | null | undefined): string | null {
  const x = a && DAY.test(a.slice(0, 10)) ? a.slice(0, 10) : null;
  const y = b && DAY.test(b.slice(0, 10)) ? b.slice(0, 10) : null;
  if (!x) return y;
  if (!y) return x;
  return x > y ? x : y;
}

// Same-page signal: the screener and the postpartum card sit on the same
// page, and the account sync only announces changes it pulled in.
const listeners = new Set<() => void>();
export function onEpdsSaved(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export function emitEpdsSaved(): void {
  for (const l of listeners) { try { l(); } catch { /* keep going */ } }
}
