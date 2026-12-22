// Test helper: an in-memory VisitQuestionsStore with the same guarantees as
// the SQL one (update only at the version read; create + move in one step,
// removing only the moved ids). `hooks.afterRead` lets a test run another
// save between a read and its write, the moment a lost update happens.
import type { StoredQuestion, VisitQuestionsStore } from './visit-questions-append.js';
import { UNSCHEDULED_VISIT_ID, landedOn } from './visit-questions-append.js';

type Row = { version: number; questions: unknown };

export function memoryVisitQuestionsStore(initial: Record<string, unknown> = {}, userId = 'u1') {
  const rows = new Map<string, Row>();
  let v = 1;
  const key = (u: string, a: string) => `${u}|${a}`;
  for (const [appt, questions] of Object.entries(initial)) rows.set(key(userId, appt), { version: v++, questions });
  const hooks: { afterRead?: (appointmentId: string) => Promise<void> | void } = {};
  const stats = { reads: 0, updates: 0, failedUpdates: 0, creates: 0, failedCreates: 0 };

  // As the SQL: moved ids that landed on `list` (same id or same text) leave the unscheduled list.
  const move = (u: string, list: StoredQuestion[], moveIds: string[]) => {
    const un = rows.get(key(u, UNSCHEDULED_VISIT_ID));
    if (!un || moveIds.length === 0) return;
    const { ids, texts } = landedOn(list);
    const raw = typeof un.questions === 'string' ? JSON.parse(un.questions) as unknown : un.questions;
    const all = Array.isArray(raw) ? raw as Array<{ id?: unknown; text?: unknown; asked?: unknown }> : [];
    const gone = (e: { id?: unknown; text?: unknown; asked?: unknown }) => {
      const id = String(e?.id ?? '');
      const t = String(e?.text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      return e?.asked === true || (moveIds.includes(id) && (ids.includes(id) || texts.includes(t)));
    };
    const kept = all.filter(e => !gone(e));
    if (kept.length === all.length) return;
    if (kept.length === 0) rows.delete(key(u, UNSCHEDULED_VISIT_ID));
    else { un.questions = kept; un.version = v++; }
  };
  const store: VisitQuestionsStore = {
    async read(u, a) {
      stats.reads++;
      const r = rows.get(key(u, a));
      const snap = r ? { version: String(r.version), questions: JSON.parse(JSON.stringify(r.questions)) as unknown } : null;
      await hooks.afterRead?.(a);
      return snap;
    },
    async update(u, a, version, list: StoredQuestion[], moveIds: string[]) {
      const r = rows.get(key(u, a));
      if (!r || String(r.version) !== version) { stats.failedUpdates++; return false; }
      r.questions = list;
      r.version = v++;
      stats.updates++;
      move(u, list, moveIds);
      return true;
    },
    async create(u, a, list: StoredQuestion[], moveIds: string[]) {
      if (rows.has(key(u, a))) { stats.failedCreates++; return false; }
      rows.set(key(u, a), { version: v++, questions: list });
      stats.creates++;
      move(u, list, moveIds);
      return true;
    },
  };
  const list = (a: string, u = userId) => {
    const r = rows.get(key(u, a));
    return r ? (r.questions as StoredQuestion[]) : null;
  };
  return { store, hooks, stats, list, rows };
}
