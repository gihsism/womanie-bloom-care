// Saves to a day's log (daily_health_signals) go through POST
// /api/me/day-log as a merge, never as a whole-row upsert: each save sends
// the day as this screen loaded it (`base`) and as she wants it (`next`),
// and the server applies only her change to the day as stored, so a pill
// tick, a calendar tap or a log from another device saved meanwhile stays
// (api/_lib/day-log-merge.ts, QA 2026-12-22 lost updates).

export interface DayLogFields {
  mood?: string[] | null;
  symptoms?: string[] | null;
  discharge?: string | null;
  notes?: string | null;
  intercourse?: unknown[] | null;
}

export type DayLogSave =
  | { ok: true; row: DayLogFields }
  | { ok: false; network: boolean; status?: number };

/**
 * A failure worth trying again later (the offline queue keeps the entry):
 * no answer, signed out for a moment (401), the day kept changing (409),
 * too many requests (429) or a server error (5xx). Anything else is a refusal.
 */
export function isRetryable(r: DayLogSave): boolean {
  if (r.ok) return false;
  if (r.network) return true;
  const st = r.status ?? 0;
  return st === 401 || st === 408 || st === 409 || st === 429 || st >= 500;
}

export async function saveDayLog(day: string, base: DayLogFields | null, next: DayLogFields): Promise<DayLogSave> {
  let r: Response;
  try {
    r = await fetch('/api/me/day-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, base, next }),
    });
  } catch {
    return { ok: false, network: true };
  }
  if (!r.ok) return { ok: false, network: false, status: r.status };
  const out = await r.json().catch(() => null) as { row?: DayLogFields } | null;
  return { ok: true, row: out?.row ?? next };
}

/** The day-log fields of a row as read from /api/db (or a queued one). */
export function dayLogFields(row: Record<string, unknown> | null | undefined): DayLogFields | null {
  if (!row) return null;
  const out: DayLogFields = {};
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null);
  if ('mood' in row) out.mood = arr(row.mood);
  if ('symptoms' in row) out.symptoms = arr(row.symptoms);
  if ('discharge' in row) out.discharge = typeof row.discharge === 'string' ? row.discharge : null;
  if ('notes' in row) out.notes = typeof row.notes === 'string' ? row.notes : null;
  if ('intercourse' in row) out.intercourse = Array.isArray(row.intercourse) ? row.intercourse : [];
  return out;
}
