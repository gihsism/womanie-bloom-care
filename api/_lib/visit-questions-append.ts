// Adding questions to "Questions to bring" (visit_questions, migration 012)
// without losing any when two tabs or devices save at the same moment.
//
// Before, every save read the whole list in the browser, added to it and
// wrote the whole list back: two saves at once and the second overwrote the
// first (last write wins). And the first save to a visit copied the
// unscheduled list over and then deleted that row, so a question added to
// it in between was gone.
//
// Now the merge runs here, on the row as it is in the database:
// - an existing list is updated only if it has not changed since it was
//   read (compare-and-swap on the row version, Postgres xmin); if it has,
//   the merge runs again on the new list, so both saves survive;
// - a visit's first list is created and, in the SAME statement, exactly the
//   unscheduled questions that were copied are taken off that list (by id).
//   A question added there meanwhile is not one of them and stays.
// Merge rules: kept in order, duplicates skipped (same id, or the same
// text ignoring case), at most MAX_QUESTIONS; what did not fit is counted
// as `full` so the app can say "your list is full", not "already there".
//
// No new table or column: the same rows the app already reads and writes.

// Same limits as src/lib/visitQuestions.ts (the app's MAX_QUESTIONS etc.).
export const MAX_QUESTIONS = 20;
export const MAX_QUESTION_CHARS = 300;
export const UNSCHEDULED_VISIT_ID = 'unscheduled';
const MAX_ID_CHARS = 120;
const MAX_ATTEMPTS = 5;

export interface StoredQuestion { id: string; text: string; asked: boolean }
export interface IncomingQuestion { id?: string; text: string; asked?: boolean }

/** Same reading as the app's parseQuestions: parsed or string JSONB, junk dropped, capped. */
export function parseStored(raw: unknown): StoredQuestion[] {
  let v = raw;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  const out: StoredQuestion[] = [];
  const seen = new Set<string>();
  for (const q of v) {
    if (!q || typeof q !== 'object') continue;
    const { id, text, asked } = q as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim()) continue;
    const key = typeof id === 'string' && id ? id : `q:${text.trim().slice(0, 40)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: key, text: text.trim().slice(0, MAX_QUESTION_CHARS), asked: asked === true });
  }
  return out.slice(0, MAX_QUESTIONS);
}

const clean = (t: string) => t.trim().replace(/\s+/g, ' ').slice(0, MAX_QUESTION_CHARS);

export type SameId = 'reword' | 'skip';

export interface MergeOutcome { list: StoredQuestion[]; added: number; changed: boolean; full: number }

/**
 * Appends `items` to `existing`, in order. Same id already there: 'reword'
 * updates its wording (keeps the tick), 'skip' leaves it. Same text (any
 * case) already there: skipped. List at MAX_QUESTIONS: counted in `full`.
 */
export function mergeQuestions(existing: StoredQuestion[], items: IncomingQuestion[], sameId: SameId = 'reword'): MergeOutcome {
  const list = existing.map(q => ({ ...q }));
  let added = 0;
  let changed = false;
  let full = 0;
  for (const it of items) {
    const text = clean(it.text);
    if (!text || !it.id) continue;
    const at = list.findIndex(q => q.id === it.id);
    if (at >= 0) {
      if (sameId === 'reword' && list[at].text !== text) { list[at] = { ...list[at], text }; changed = true; }
      continue;
    }
    const lower = text.toLowerCase();
    if (list.some(q => q.text.trim().toLowerCase() === lower)) continue;
    if (list.length >= MAX_QUESTIONS) { full++; continue; }
    list.push({ id: it.id, text, asked: it.asked === true });
    added++;
    changed = true;
  }
  return { list, added, changed, full };
}

/** The three database steps, each one atomic on its own (see neonVisitQuestionsStore). */
export interface VisitQuestionsStore {
  read(userId: string, appointmentId: string): Promise<{ version: string; questions: unknown } | null>;
  /** Writes `list` only if the row is still at `version`; false if it changed meanwhile. */
  update(userId: string, appointmentId: string, version: string, list: StoredQuestion[], nowIso: string): Promise<boolean>;
  /**
   * Creates the row with `list` (false if it exists by now) and, in the same
   * statement, takes the questions with `moveIds` off the unscheduled list.
   */
  create(userId: string, appointmentId: string, list: StoredQuestion[], moveIds: string[], nowIso: string): Promise<boolean>;
}

export interface AppendRequest {
  appointmentId: string;
  items: IncomingQuestion[];
  /** A visit's first list starts with these (the card's own questions), used only when it has no row yet. */
  seed?: IncomingQuestion[];
  /** Save the seed even if `items` adds nothing (the card's "Save for my visit"). */
  saveSeed?: boolean;
  /** Unscheduled questions copied into the seed: taken off that list when the visit's row is created. */
  moveIds?: string[];
  sameId?: SameId;
}

export type AppendResult =
  | { ok: true; list: StoredQuestion[]; added: number; changed: boolean; full: number; created: boolean }
  | { ok: false; error: 'conflict' };

export async function appendVisitQuestions(
  store: VisitQuestionsStore,
  userId: string,
  req: AppendRequest,
  now: number = Date.now(),
): Promise<AppendResult> {
  const nowIso = new Date(now).toISOString();
  const sameId = req.sameId ?? 'reword';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = await store.read(userId, req.appointmentId);
    if (row) {
      const m = mergeQuestions(parseStored(row.questions), req.items, sameId);
      if (!m.changed) return { ok: true, ...m, created: false };
      if (await store.update(userId, req.appointmentId, row.version, m.list, nowIso)) return { ok: true, ...m, created: false };
      continue; // Someone saved in between: merge again on her new list.
    }
    const seed = mergeQuestions([], req.seed ?? [], 'skip').list;
    const m = mergeQuestions(seed, req.items, sameId);
    if (!m.changed && !(req.saveSeed && seed.length > 0)) return { ok: true, ...m, created: false };
    const moveIds = req.appointmentId === UNSCHEDULED_VISIT_ID ? [] : (req.moveIds ?? []);
    if (await store.create(userId, req.appointmentId, m.list, moveIds, nowIso)) return { ok: true, ...m, created: true };
    // Created by another save meanwhile: add to that list instead.
  }
  return { ok: false, error: 'conflict' };
}

/** Validates the request body; null when it is not one. */
export function parseAppendRequest(body: unknown, now: number = Date.now()): AppendRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const appointmentId = b.appointmentId;
  if (typeof appointmentId !== 'string' || !appointmentId || appointmentId.length > MAX_ID_CHARS) return null;
  const list = (v: unknown, max: number): IncomingQuestion[] | null => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > max) return null;
    const out: IncomingQuestion[] = [];
    for (const [i, q] of v.entries()) {
      if (!q || typeof q !== 'object') return null;
      const { id, text, asked } = q as Record<string, unknown>;
      if (typeof text !== 'string' || text.length > 2000) return null;
      if (id !== undefined && (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS)) return null;
      out.push({ id: (id as string | undefined) ?? `own:${now.toString(36)}${i ? `-${i}` : ''}`, text, asked: asked === true });
    }
    return out;
  };
  const items = list(b.items, MAX_QUESTIONS);
  const seed = list(b.seed, MAX_QUESTIONS);
  if (!items || !seed) return null;
  let moveIds: string[] = [];
  if (b.moveIds !== undefined) {
    if (!Array.isArray(b.moveIds) || b.moveIds.length > 100) return null;
    if (!b.moveIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_CHARS)) return null;
    moveIds = b.moveIds as string[];
  }
  const sameId = b.sameId === undefined ? 'reword' : b.sameId;
  if (sameId !== 'reword' && sameId !== 'skip') return null;
  return { appointmentId, items, seed, saveSeed: b.saveSeed === true, moveIds, sameId };
}

// The stored value, as an array, also when an old save stored it as a JSON string.
const ARRAY_OF = (col: string) => `CASE
      WHEN jsonb_typeof(${col}) = 'array' THEN ${col}
      WHEN jsonb_typeof(${col}) = 'string' AND left(${col} #>> '{}', 1) = '[' THEN (${col} #>> '{}')::jsonb
      ELSE '[]'::jsonb END`;

type Sql = { query: (text: string, params: unknown[]) => Promise<unknown> };
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : []) as Array<Record<string, unknown>>;

export function neonVisitQuestionsStore(sql: Sql): VisitQuestionsStore {
  return {
    async read(userId, appointmentId) {
      const rows = rowsOf(await sql.query(
        `SELECT xmin::text AS version, questions FROM visit_questions
          WHERE user_id = $1 AND appointment_id = $2`,
        [userId, appointmentId],
      ));
      return rows[0] ? { version: String(rows[0].version), questions: rows[0].questions } : null;
    },
    async update(userId, appointmentId, version, list, nowIso) {
      // xmin changes with every write to the row: a save that came in
      // after our read makes this match nothing, and we merge again.
      const rows = rowsOf(await sql.query(
        `UPDATE visit_questions SET questions = $4::jsonb, updated_at = $5
          WHERE user_id = $1 AND appointment_id = $2 AND xmin::text = $3
          RETURNING id`,
        [userId, appointmentId, version, JSON.stringify(list), nowIso],
      ));
      return rows.length > 0;
    },
    async create(userId, appointmentId, list, moveIds, nowIso) {
      // One statement, so one transaction: the row is created and the
      // copied questions leave the unscheduled list together, or neither.
      // Only the ids that were copied are removed (the list is re-read
      // here, under the row lock), so a question added meanwhile stays.
      const rows = rowsOf(await sql.query(
        `WITH ins AS (
           INSERT INTO visit_questions (user_id, appointment_id, questions, updated_at)
           VALUES ($1, $2, $3::jsonb, $4)
           ON CONFLICT (user_id, appointment_id) DO NOTHING
           RETURNING id
         ), moved AS (
           UPDATE visit_questions v SET
             questions = COALESCE((
               SELECT jsonb_agg(e ORDER BY n)
                 FROM jsonb_array_elements(${ARRAY_OF('v.questions')}) WITH ORDINALITY AS t(e, n)
                WHERE NOT (COALESCE(e->>'id', '') = ANY($5::text[]))
             ), '[]'::jsonb),
             updated_at = $4
           WHERE v.user_id = $1 AND v.appointment_id = $6
             AND cardinality($5::text[]) > 0
             AND EXISTS (SELECT 1 FROM ins)
           RETURNING v.id
         )
         SELECT (SELECT count(*) FROM ins)::int AS created, (SELECT count(*) FROM moved)::int AS moved`,
        [userId, appointmentId, JSON.stringify(list), nowIso, moveIds, UNSCHEDULED_VISIT_ID],
      ));
      const created = Number(rows[0]?.created ?? 0) > 0;
      if (created && moveIds.length > 0) {
        // Everything moved: drop the now-empty list (a save adding to it
        // meanwhile makes it non-empty, and then it stays).
        await sql.query(
          `DELETE FROM visit_questions
            WHERE user_id = $1 AND appointment_id = $2 AND questions = '[]'::jsonb`,
          [userId, UNSCHEDULED_VISIT_ID],
        );
      }
      return created;
    },
  };
}
