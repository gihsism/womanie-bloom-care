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
// - her edits (tick, untick, remove, reword) go the same way, by question
//   id on the list as stored: an id no longer there is left alone, so an
//   edit from a stale tab never brings a removed or moved question back;
// - moved questions leave the unscheduled list only once they are on the
//   visit's list (same id or same text), also when another tab created that
//   list first; one that did not fit (full) stays where it was;
// - retries wait 20-80 ms (jitter) so colliding saves spread out.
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

export type Op =
  | { op: 'tick' | 'untick' | 'remove'; id: string }
  | { op: 'reword'; id: string; text: string };

/**
 * Applies her edits by question id to the list as stored: tick, untick,
 * remove, reword. An id that is not on the list (removed or moved by
 * another tab) is left alone, so an edit never brings a question back. A
 * reword to the text of another question on the list is skipped (no
 * duplicates).
 */
export function applyOps(existing: StoredQuestion[], ops: Op[]): { list: StoredQuestion[]; changed: boolean } {
  let list = existing.map(q => ({ ...q }));
  let changed = false;
  for (const o of ops) {
    const at = list.findIndex(q => q.id === o.id);
    if (at < 0) continue;
    if (o.op === 'remove') { list = list.filter(q => q.id !== o.id); changed = true; continue; }
    if (o.op !== 'reword') {
      const asked = o.op === 'tick';
      if (list[at].asked !== asked) { list[at] = { ...list[at], asked }; changed = true; }
      continue;
    }
    const text = clean(o.text);
    if (!text || list[at].text === text) continue;
    if (list.some((q, i) => i !== at && q.text.trim().toLowerCase() === text.toLowerCase())) continue;
    list[at] = { ...list[at], text };
    changed = true;
  }
  return { list, changed };
}

/** The three database steps, each one atomic on its own (see neonVisitQuestionsStore). */
export interface VisitQuestionsStore {
  read(userId: string, appointmentId: string): Promise<{ version: string; questions: unknown } | null>;
  /**
   * Writes `list` only if the row is still at `version` (false if it
   * changed meanwhile) and, in the same statement, takes the `moveIds`
   * questions that are now on `list` off the unscheduled list.
   */
  update(userId: string, appointmentId: string, version: string, list: StoredQuestion[], moveIds: string[], nowIso: string): Promise<boolean>;
  /**
   * Creates the row with `list` (false if it exists by now) and, in the same
   * statement, takes the `moveIds` questions that are now on `list` off the
   * unscheduled list.
   */
  create(userId: string, appointmentId: string, list: StoredQuestion[], moveIds: string[], nowIso: string): Promise<boolean>;
}

/**
 * Which unscheduled questions really landed on `list`: by id, or by the same
 * text (a duplicate skipped in favour of the one already there). One that
 * did not fit (full list) is not among them and stays where it was.
 */
export function landedOn(list: StoredQuestion[]): { ids: string[]; texts: string[] } {
  return { ids: list.map(q => q.id), texts: list.map(q => q.text.trim().toLowerCase()) };
}

/**
 * What stays on her unscheduled list once `list` (a visit's new list) was
 * written with `moveIds`: the JavaScript twin of the WHERE in MOVED_CTE
 * below, for the in-memory stores (visit-questions-memory-store.ts for the
 * unit tests, e2e-local/mock-saves.ts for the local browser suite). The SQL
 * cannot call this, so keep the two in step: the test "MOVED_CTE and
 * unscheduledAfterMove agree" fails when the SQL predicate changes.
 * A moved id leaves when it landed on `list` (same id, or same text ignoring
 * case and spacing); an asked question leaves on any move.
 */
export function unscheduledAfterMove(unscheduled: unknown, list: StoredQuestion[], moveIds: string[]): unknown[] {
  if (moveIds.length === 0) return asArray(unscheduled);
  const { ids, texts } = landedOn(list);
  const field = (e: unknown, k: string): string | null => {
    // As Postgres e->>'k': NULL for a missing key or a non-object element.
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    const v = (e as Record<string, unknown>)[k];
    if (v === undefined || v === null) return null;
    return typeof v === 'string' ? v : JSON.stringify(v);
  };
  return asArray(unscheduled).filter((e) => {
    const id = field(e, 'id') ?? '';
    const text = (field(e, 'text') ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const moved = moveIds.includes(id) && (ids.includes(id) || texts.includes(text));
    return !(moved || field(e, 'asked') === 'true');
  });
}

// As ARRAY_OF below: the stored array, also when it was stored as a JSON string.
function asArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.startsWith('[')) {
    try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  return [];
}

export interface AppendRequest {
  appointmentId: string;
  items: IncomingQuestion[];
  /** A visit's first list starts with these (the card's own questions), used only when it has no row yet. */
  seed?: IncomingQuestion[];
  /** Save the seed even if `items` adds nothing (the card's "Save for my visit"). */
  saveSeed?: boolean;
  /** Unscheduled questions copied over: taken off that list once they are on this one (new or existing). */
  moveIds?: string[];
  sameId?: SameId;
  /** Her edits by id (tick, untick, remove, reword), applied before `items`. */
  ops?: Op[];
}

export type AppendResult =
  | { ok: true; list: StoredQuestion[]; added: number; changed: boolean; full: number; created: boolean; exists: boolean }
  | { ok: false; error: 'conflict' };

/** 20-80 ms, so saves that collided do not collide again in lockstep. */
export const jitter = () => new Promise<void>(r => setTimeout(r, 20 + Math.random() * 60));

export async function appendVisitQuestions(
  store: VisitQuestionsStore,
  userId: string,
  req: AppendRequest,
  now: number = Date.now(),
  pause: () => Promise<void> = jitter,
): Promise<AppendResult> {
  const nowIso = new Date(now).toISOString();
  const sameId = req.sameId ?? 'reword';
  const ops = req.ops ?? [];
  const moveIds = req.appointmentId === UNSCHEDULED_VISIT_ID ? [] : (req.moveIds ?? []);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await pause();
    const row = await store.read(userId, req.appointmentId);
    if (row) {
      const edited = applyOps(parseStored(row.questions), ops);
      const m = mergeQuestions(edited.list, req.items, sameId);
      const changed = edited.changed || m.changed;
      // Something to take off the unscheduled list also needs a write here.
      if (!changed && moveIds.length === 0) return { ok: true, ...m, changed, created: false, exists: true };
      if (await store.update(userId, req.appointmentId, row.version, m.list, moveIds, nowIso)) {
        return { ok: true, ...m, changed, created: false, exists: true };
      }
      continue; // Someone saved in between: apply again on her new list.
    }
    // No list yet: edits have nothing to act on (never recreate one).
    const seed = mergeQuestions([], req.seed ?? [], 'skip').list;
    const m = mergeQuestions(seed, req.items, sameId);
    if (!m.changed && !(req.saveSeed && seed.length > 0)) return { ok: true, ...m, created: false, exists: false };
    if (await store.create(userId, req.appointmentId, m.list, moveIds, nowIso)) return { ok: true, ...m, created: true, exists: true };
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
  const ops: Op[] = [];
  if (b.ops !== undefined) {
    if (!Array.isArray(b.ops) || b.ops.length > 40) return null;
    for (const o of b.ops) {
      if (!o || typeof o !== 'object') return null;
      const { op, id, text } = o as Record<string, unknown>;
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS) return null;
      if (op === 'tick' || op === 'untick' || op === 'remove') ops.push({ op, id });
      else if (op === 'reword' && typeof text === 'string' && text.length <= 2000) ops.push({ op, id, text });
      else return null;
    }
  }
  return { appointmentId, items, seed, saveSeed: b.saveSeed === true, moveIds, sameId, ops };
}

// The stored value, as an array, also when an old save stored it as a JSON string.
const ARRAY_OF = (col: string) => `CASE
      WHEN jsonb_typeof(${col}) = 'array' THEN ${col}
      WHEN jsonb_typeof(${col}) = 'string' AND left(${col} #>> '{}', 1) = '[' THEN (${col} #>> '{}')::jsonb
      ELSE '[]'::jsonb END`;

type Sql = { query: (text: string, params: unknown[]) => Promise<unknown> };
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : []) as Array<Record<string, unknown>>;

// Takes the moved questions off her unscheduled list, in the statement that
// wrote the visit's list (`after` = that write's CTE, so nothing moves if
// the write did not happen). Only ids in $m that are now on the visit's
// list (same id, or same text) are removed; the list is re-read under the
// row lock, so a question added meanwhile stays.
const MOVED_CTE = (after: string, p: { user: number; now: number; move: number; ids: number; texts: number; un: number }) => `
           UPDATE visit_questions v SET
             questions = COALESCE((
               SELECT jsonb_agg(e ORDER BY n)
                 FROM jsonb_array_elements(${ARRAY_OF('v.questions')}) WITH ORDINALITY AS t(e, n)
                WHERE NOT (
                  (COALESCE(e->>'id', '') = ANY($${p.move}::text[])
                   AND (COALESCE(e->>'id', '') = ANY($${p.ids}::text[])
                        OR regexp_replace(lower(btrim(COALESCE(e->>'text', ''))), '\\s+', ' ', 'g') = ANY($${p.texts}::text[])))
                  -- Questions already asked don't travel to the visit; on a move they
                  -- leave the unscheduled list too (as before this change), so hidden
                  -- asked rows never count toward the 20 cap or the duplicate check.
                  OR e->>'asked' = 'true'
                )
             ), '[]'::jsonb),
             updated_at = $${p.now}
           WHERE v.user_id = $${p.user} AND v.appointment_id = $${p.un}
             AND cardinality($${p.move}::text[]) > 0
             AND EXISTS (SELECT 1 FROM ${after})
           RETURNING v.id`;

export function neonVisitQuestionsStore(sql: Sql): VisitQuestionsStore {
  // Everything moved: drop the now-empty list (a save adding to it
  // meanwhile makes it non-empty, and then it stays).
  const dropEmptyUnscheduled = (userId: string) => sql.query(
    `DELETE FROM visit_questions
      WHERE user_id = $1 AND appointment_id = $2 AND questions = '[]'::jsonb`,
    [userId, UNSCHEDULED_VISIT_ID],
  );
  return {
    async read(userId, appointmentId) {
      const rows = rowsOf(await sql.query(
        `SELECT xmin::text AS version, questions FROM visit_questions
          WHERE user_id = $1 AND appointment_id = $2`,
        [userId, appointmentId],
      ));
      return rows[0] ? { version: String(rows[0].version), questions: rows[0].questions } : null;
    },
    async update(userId, appointmentId, version, list, moveIds, nowIso) {
      // xmin changes with every write to the row: a save that came in
      // after our read makes this match nothing, and we apply again.
      const { ids, texts } = landedOn(list);
      const rows = rowsOf(await sql.query(
        `WITH upd AS (
           UPDATE visit_questions SET questions = $4::jsonb, updated_at = $5
            WHERE user_id = $1 AND appointment_id = $2 AND xmin::text = $3
            RETURNING id
         ), moved AS (${MOVED_CTE('upd', { user: 1, now: 5, move: 6, ids: 7, texts: 8, un: 9 })}
         )
         SELECT (SELECT count(*) FROM upd)::int AS updated, (SELECT count(*) FROM moved)::int AS moved`,
        [userId, appointmentId, version, JSON.stringify(list), nowIso, moveIds, ids, texts, UNSCHEDULED_VISIT_ID],
      ));
      const updated = Number(rows[0]?.updated ?? 0) > 0;
      if (updated && Number(rows[0]?.moved ?? 0) > 0) await dropEmptyUnscheduled(userId);
      return updated;
    },
    async create(userId, appointmentId, list, moveIds, nowIso) {
      // One statement, so one transaction: the row is created and the
      // copied questions leave the unscheduled list together, or neither.
      const { ids, texts } = landedOn(list);
      const rows = rowsOf(await sql.query(
        `WITH ins AS (
           INSERT INTO visit_questions (user_id, appointment_id, questions, updated_at)
           VALUES ($1, $2, $3::jsonb, $4)
           ON CONFLICT (user_id, appointment_id) DO NOTHING
           RETURNING id
         ), moved AS (${MOVED_CTE('ins', { user: 1, now: 4, move: 5, ids: 7, texts: 8, un: 6 })}
         )
         SELECT (SELECT count(*) FROM ins)::int AS created, (SELECT count(*) FROM moved)::int AS moved`,
        [userId, appointmentId, JSON.stringify(list), nowIso, moveIds, UNSCHEDULED_VISIT_ID, ids, texts],
      ));
      const created = Number(rows[0]?.created ?? 0) > 0;
      if (created && Number(rows[0]?.moved ?? 0) > 0) await dropEmptyUnscheduled(userId);
      return created;
    },
  };
}
