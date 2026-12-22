// The lochia card's two warnings and its day strip (PostpartumLochiaCard).
// Pure, so the windows are unit-tested (QA 2026-12-21 #3/#4).
//
// Both warnings read the CALENDAR days just before today, not "the last
// N entries she logged": a few red days logged in week 1 and nothing since
// used to say "still bright red past week 2" on day 30.

export type LochiaLevel = 'none' | 'spotting' | 'light-red' | 'heavy-red' | 'pink-brown' | 'yellow-clear';

export interface LochiaEntry { date: Date; level: LochiaLevel }

export const LOCHIA_SEVERITY: Record<LochiaLevel, number> = {
  none: 0,
  'yellow-clear': 1,
  'pink-brown': 2,
  spotting: 2,
  'light-red': 3,
  'heavy-red': 4,
};

/** The card hides itself after this day (birth day = day 0). */
export const LOCHIA_LAST_DAY = 56;
/** "Persistent red" looks at the last 7 days, "re-bleed" at the last 10. */
const RED_WINDOW_DAYS = 7;
const REBLEED_WINDOW_DAYS = 10;

const dayNo = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;

export function lochiaAlerts(entries: LochiaEntry[], now: Date, birth: Date): { persistentRed: boolean; reBleed: boolean } {
  const today = dayNo(now);
  const since = today - dayNo(birth);
  const within = (n: number) => entries
    .filter(e => { const d = today - dayNo(e.date); return d >= 0 && d < n && dayNo(e.date) >= dayNo(birth); })
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  // Re-bleeding: red after 3+ logged days of yellow / pink / spotting.
  let reBleed = false;
  const recent = within(REBLEED_WINDOW_DAYS);
  if (recent.length >= 4) {
    let fading = 0;
    for (const e of recent) {
      const s = LOCHIA_SEVERITY[e.level];
      if (s <= 2) fading++;
      else if (fading >= 3) { reBleed = true; break; }
      else fading = 0;
    }
  }

  // Bright red on (nearly) every logged day of the last week, past week 2.
  let persistentRed = false;
  if (since >= 14) {
    const week = within(RED_WINDOW_DAYS);
    const red = week.filter(e => LOCHIA_SEVERITY[e.level] >= 3).length;
    persistentRed = week.length >= 3 && red >= week.length - 1;
  }
  return { persistentRed, reBleed };
}

/** Cells in the day strip: birth day (day 0) to today, while the card shows. */
export function lochiaStripDays(daysPostpartum: number): number {
  return Math.max(0, Math.min(LOCHIA_LAST_DAY, daysPostpartum) + 1);
}
