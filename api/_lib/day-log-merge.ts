// Saving a day's log (daily_health_signals, one row per day) without losing
// what another card, tab or device saved to the same day.
//
// Several places write the same row: the daily log form (mood, symptoms,
// discharge and the notes with flow, BBT, sleep, pain...), the cycle
// calendar's day sheet, the pill card and the ovulation-test card (one
// segment of the notes each), and the offline queue sending a log saved
// without connection. Each used to send its whole copy of the row (upsert,
// last write wins): ticking the pill and then saving the daily log form
// opened before dropped the pill tick; two quick taps on the calendar
// could land in the wrong order; a log queued offline replaced everything
// saved on another device since.
//
// Now each save sends `base` (the day as that screen loaded it) and `next`
// (the day as she wants it), and the merge runs here on the row as stored:
// - mood and symptoms: what she ticked is added, what she unticked goes,
//   the rest stays as stored (also ticks made elsewhere);
// - intercourse entries: counted, so adding one adds one;
// - discharge: her value if she changed it, else the stored one;
// - notes: merged segment by segment ("Pill: on-time", "BBT: 36.6°C", her
//   own words...). A segment she added or removed is added or removed;
//   one she added with the same label as a stored one ("Pill: late" over
//   "Pill: on-time") replaces it; the rest stays as stored.
// The write is a compare-and-swap on the row version (Postgres xmin); if
// another save landed in between, the merge runs again on the new row.
// A day without a row is created (ON CONFLICT DO NOTHING: if another save
// created it meanwhile, the merge runs on that one).
//
// No new table or column. Rows are always the session user's (user_id from
// the session, never from the body), as /api/db scopes daily_health_signals.

import { jitter } from './visit-questions-append.js';

const MAX_ATTEMPTS = 5;
const MAX_TAGS = 60;
const MAX_TAG_CHARS = 80;
const MAX_NOTES_CHARS = 4000;
const MAX_INTERCOURSE = 30;

export interface DayFields {
  mood?: string[] | null;
  symptoms?: string[] | null;
  discharge?: string | null;
  notes?: string | null;
  intercourse?: unknown[] | null;
}
const FIELDS = ['mood', 'symptoms', 'discharge', 'notes', 'intercourse'] as const;
type Field = typeof FIELDS[number];

export interface DayLogRequest {
  day: string;
  /** The day as the screen loaded it; null = it showed an empty day. */
  base: DayFields | null;
  /** Only the fields given here are saved. */
  next: DayFields;
}

// ── Merge rules (pure) ─────────────────────────────────────────────

const tags = (v: unknown): string[] => {
  if (typeof v === 'string') {
    // A text[] read back as a Postgres literal "{a,b}" by an old driver.
    const s = v.trim();
    if (s.startsWith('{') && s.endsWith('}')) return s.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, '').trim()).filter(Boolean);
    return [];
  }
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
};

/** Set merge: stored + what she added - what she removed (relative to what she saw). */
export function mergeTags(base: unknown, next: unknown, stored: unknown): string[] {
  const b = new Set(tags(base));
  const n = tags(next);
  const nSet = new Set(n);
  const out = tags(stored).filter(t => !(b.has(t) && !nSet.has(t)));
  for (const t of n) if (!b.has(t) && !out.includes(t)) out.push(t);
  return [...new Set(out)];
}

const entries = (v: unknown): unknown[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v : [];
};
const ck = (v: unknown) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
  : v);

/** Multiset merge (two equal entries are two): stored + (next - base) per entry, never below zero. */
export function mergeEntries(base: unknown, next: unknown, stored: unknown): unknown[] {
  const count = (list: unknown[]) => {
    const m = new Map<string, number>();
    for (const e of list) m.set(ck(e), (m.get(ck(e)) ?? 0) + 1);
    return m;
  };
  const b = count(entries(base));
  const n = count(entries(next));
  const out: unknown[] = [];
  const left = new Map<string, number>();
  for (const k of new Set([...b.keys(), ...n.keys()])) left.set(k, (n.get(k) ?? 0) - (b.get(k) ?? 0));
  for (const e of entries(stored)) {
    const k = ck(e);
    const d = left.get(k) ?? 0;
    if (d < 0) { left.set(k, d + 1); continue; } // She removed one of these.
    out.push(e);
  }
  for (const e of entries(next)) {
    const k = ck(e);
    const d = left.get(k) ?? 0;
    if (d > 0) { out.push(e); left.set(k, d - 1); } // She added one of these.
  }
  return out;
}

/** The note's segments, split as the app joins them (". "), so "BBT: 36.6°C" stays whole. */
export function segments(notes: unknown): string[] {
  if (typeof notes !== 'string') return [];
  return notes.split(/\.\s+|\.$/).map(s => s.trim()).filter(Boolean);
}

/** "Pill" for "Pill: late", "Sleep quality" for "Sleep quality: 4/5"; null for her own words. */
export function segmentLabel(s: string): string | null {
  const m = /^([A-Za-z][A-Za-z ]{0,24}):\s/.exec(s);
  return m ? m[1].toLowerCase() : null;
}

export function mergeNotes(base: unknown, next: unknown, stored: unknown): string | null {
  const b = segments(base);
  const n = segments(next);
  const bSet = new Set(b);
  const nSet = new Set(n);
  const removed = new Set(b.filter(s => !nSet.has(s)));
  const added = n.filter(s => !bSet.has(s));
  const addedLabels = new Set(added.map(segmentLabel).filter((l): l is string => !!l));
  const out = segments(stored).filter(s => {
    if (removed.has(s)) return false;
    const l = segmentLabel(s);
    return !(l && addedLabels.has(l)); // Replaced by her new value for that label.
  });
  for (const s of added) if (!out.includes(s)) out.push(s);
  return out.length ? out.join('. ') : null;
}

const scalar = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** The stored row with her edit applied. Only the fields in `next` are touched. */
export function mergeDay(base: DayFields | null, next: DayFields, stored: DayFields | null): DayFields {
  const b = base ?? {};
  const s = stored ?? {};
  const out: DayFields = {};
  for (const f of FIELDS) {
    if (!(f in next)) continue;
    if (f === 'mood' || f === 'symptoms') {
      const v = mergeTags(b[f], next[f], s[f]);
      out[f] = v.length ? v : (Array.isArray(next[f]) ? [] : null);
    } else if (f === 'intercourse') {
      out[f] = mergeEntries(b[f], next[f], s[f]);
    } else if (f === 'notes') {
      out[f] = mergeNotes(b[f], next[f], s[f]);
    } else {
      out[f] = scalar(next[f]) !== scalar(b[f]) ? scalar(next[f]) : scalar(s[f]);
    }
  }
  return out;
}

function sameFields(a: DayFields, s: DayFields | null): boolean {
  if (!s) return false;
  for (const f of Object.keys(a) as Field[]) {
    const x = a[f];
    const y = s[f];
    if (f === 'mood' || f === 'symptoms') {
      if (JSON.stringify(tags(x)) !== JSON.stringify(tags(y))) return false; // null and [] alike
    } else if (f === 'intercourse') {
      if (JSON.stringify(entries(x).map(ck)) !== JSON.stringify(entries(y).map(ck))) return false;
    } else if ((x ?? null) !== (y ?? null)) return false;
  }
  return true;
}

// ── Save loop ──────────────────────────────────────────────────────

export interface DayLogStore {
  read(userId: string, day: string): Promise<{ version: string; row: DayFields } | null>;
  /** Writes `fields` only if the row is still at `version`; false if it changed meanwhile. */
  update(userId: string, day: string, version: string, fields: DayFields): Promise<boolean>;
  /** Creates the day's row; false if it exists by now. */
  create(userId: string, day: string, fields: DayFields): Promise<boolean>;
}

export type DayLogResult =
  | { ok: true; row: DayFields; created: boolean; changed: boolean }
  | { ok: false; error: 'conflict' };

export async function saveDayLog(
  store: DayLogStore,
  userId: string,
  req: DayLogRequest,
  pause: () => Promise<void> = jitter,
): Promise<DayLogResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await pause();
    const cur = await store.read(userId, req.day);
    const fields = mergeDay(req.base, req.next, cur?.row ?? null);
    const row = { ...(cur?.row ?? {}), ...fields };
    if (cur) {
      if (sameFields(fields, cur.row)) return { ok: true, row, created: false, changed: false };
      if (await store.update(userId, req.day, cur.version, fields)) return { ok: true, row, created: false, changed: true };
      continue; // Someone saved in between: merge again on the new row.
    }
    if (await store.create(userId, req.day, fields)) return { ok: true, row, created: true, changed: true };
    // Created by another save meanwhile: merge into that one.
  }
  return { ok: false, error: 'conflict' };
}

// ── Request ────────────────────────────────────────────────────────

function parseFields(v: unknown): DayFields | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: DayFields = {};
  for (const f of ['mood', 'symptoms'] as const) {
    if (!(f in o)) continue;
    const x = o[f];
    if (x === null) { out[f] = null; continue; }
    if (!Array.isArray(x) || x.length > MAX_TAGS || !x.every(t => typeof t === 'string' && t.length <= MAX_TAG_CHARS)) return null;
    out[f] = x as string[];
  }
  if ('discharge' in o) {
    const x = o.discharge;
    if (x !== null && (typeof x !== 'string' || x.length > MAX_TAG_CHARS)) return null;
    out.discharge = x as string | null;
  }
  if ('notes' in o) {
    const x = o.notes;
    if (x !== null && (typeof x !== 'string' || x.length > MAX_NOTES_CHARS)) return null;
    out.notes = x as string | null;
  }
  if ('intercourse' in o) {
    const x = o.intercourse;
    if (x !== null && (!Array.isArray(x) || x.length > MAX_INTERCOURSE || !x.every(e => e && typeof e === 'object' && !Array.isArray(e)))) return null;
    out.intercourse = (x as unknown[] | null) ?? [];
  }
  return out;
}

/** Validates the request body; null when it is not one. */
export function parseDayLogRequest(body: unknown): DayLogRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day)) return null;
  const next = parseFields(b.next);
  if (!next || Object.keys(next).length === 0) return null;
  let base: DayFields | null = null;
  if (b.base !== undefined && b.base !== null) {
    base = parseFields(b.base);
    if (!base) return null;
  }
  return { day: b.day, base, next };
}

// ── Database ───────────────────────────────────────────────────────

type Sql = { query: (text: string, params: unknown[]) => Promise<unknown> };
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : []) as Array<Record<string, unknown>>;

// Values go to Postgres exactly as the app's own upsert sent them (arrays
// for mood/symptoms), so the column types stay what they are; intercourse
// (JSONB) is sent as JSON text.
const param = (f: Field, v: unknown) => (f === 'intercourse' ? JSON.stringify(v ?? []) : v);

export function neonDayLogStore(sql: Sql): DayLogStore {
  return {
    async read(userId, day) {
      const rows = rowsOf(await sql.query(
        `SELECT xmin::text AS version, mood, symptoms, discharge, notes, intercourse
           FROM daily_health_signals WHERE user_id = $1 AND signal_date = $2`,
        [userId, day],
      ));
      const r = rows[0];
      if (!r) return null;
      return {
        version: String(r.version),
        row: {
          mood: (r.mood as string[] | null) ?? null,
          symptoms: (r.symptoms as string[] | null) ?? null,
          discharge: (r.discharge as string | null) ?? null,
          notes: (r.notes as string | null) ?? null,
          intercourse: entries(r.intercourse),
        },
      };
    },
    async update(userId, day, version, fields) {
      const cols = FIELDS.filter(f => f in fields);
      const sets = cols.map((c, i) => `${c} = $${i + 4}`);
      const rows = rowsOf(await sql.query(
        `UPDATE daily_health_signals SET ${[...sets, 'updated_at = now()'].join(', ')}
          WHERE user_id = $1 AND signal_date = $2 AND xmin::text = $3
          RETURNING id`,
        [userId, day, version, ...cols.map(c => param(c, fields[c]))],
      ));
      return rows.length > 0;
    },
    async create(userId, day, fields) {
      const cols = FIELDS.filter(f => f in fields);
      const rows = rowsOf(await sql.query(
        `INSERT INTO daily_health_signals (user_id, signal_date${cols.map(c => `, ${c}`).join('')})
         VALUES ($1, $2${cols.map((_, i) => `, $${i + 3}`).join('')})
         ON CONFLICT (user_id, signal_date) DO NOTHING
         RETURNING id`,
        [userId, day, ...cols.map(c => param(c, fields[c]))],
      ));
      return rows.length > 0;
    },
  };
}
