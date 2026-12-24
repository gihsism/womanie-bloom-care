import { useEffect, useState } from 'react';

/** The device's local calendar day as YYYY-MM-DD. */
export function localDayKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Today's local date, re-read every minute and whenever the app comes back
 * to the front, so a screen left open past midnight moves on to the new day
 * (QA 2026-12-24: the pill page kept "today" = yesterday after midnight, and
 * "Mark as Taken" then ticked yesterday's pill).
 */
export function useLocalToday(): string {
  const [today, setToday] = useState(() => localDayKey());
  useEffect(() => {
    const check = () => setToday(prev => { const now = localDayKey(); return now === prev ? prev : now; });
    const t = window.setInterval(check, 60_000);
    const onVisible = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}
