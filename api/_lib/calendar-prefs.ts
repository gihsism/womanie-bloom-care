// Which events her calendar feed carries (Me -> Calendar). No imports, so
// the app (src/lib/calendarFeed.ts) and the server (calendar-feed.ts,
// me/calendar-feed.ts) share it without pulling server code into the page.

export interface CalendarPrefs {
  visits: boolean;
  period: boolean;
  fertile: boolean;
  checkups: boolean;
  pill: boolean;
  /** Event titles say what it is ("Period expected") instead of "Womanie: reminder". */
  details: boolean;
}

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = {
  visits: true, period: true, fertile: false, checkups: false, pill: false, details: false,
};

export const CALENDAR_PREF_KEYS = Object.keys(DEFAULT_CALENDAR_PREFS) as Array<keyof CalendarPrefs>;

/** Stored prefs (JSONB, or its text) -> a full set; anything unknown takes the default. */
export function parseCalendarPrefs(raw: unknown): CalendarPrefs {
  let v: unknown = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_CALENDAR_PREFS };
  for (const k of CALENDAR_PREF_KEYS) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}

