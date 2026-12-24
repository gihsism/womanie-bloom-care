import { saveAppData, parseAppDataRequest, type AppDataStore } from '../api/_lib/app-data-merge';
import { saveDayLog, parseDayLogRequest, type DayLogStore, type DayFields } from '../api/_lib/day-log-merge';
import { savePlan, parsePlanRequest, type PlanStore } from '../api/_lib/plan-merge';
import {
  appendVisitQuestions, parseAppendRequest, landedOn, UNSCHEDULED_VISIT_ID,
  type VisitQuestionsStore, type StoredQuestion,
} from '../api/_lib/visit-questions-append';
import type { Row, Tables } from './mock-api';

// The merged-save endpoints of 2026-12-22 (POST /api/me/day-log, app-data,
// plan, visit-questions), answered in the browser for the local suite. Each
// runs the server's own merge code (api/_lib/*-merge.ts) on an in-memory
// store over the mock's tables, so a save lands in the same table rows the
// page reads back through /api/db, as on the server. Column formats follow
// what the mock already holds: user_app_data.value parsed (JSONB), plans and
// question lists as JSON text, as the old whole-row writes stored them.

let seq = 0;
const newId = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`;
const noPause = () => Promise.resolve();

/** Row versions (Postgres xmin in the real stores): bumped on every write here. */
const versions = new WeakMap<Row, number>();
const versionOf = (r: Row) => String(versions.get(r) ?? 0);
const bump = (r: Row) => versions.set(r, (versions.get(r) ?? 0) + 1);

const DAY_FIELDS = ['mood', 'symptoms', 'discharge', 'notes', 'intercourse'] as const;

function dayLogStore(tables: Tables): DayLogStore {
  const find = (userId: string, day: string) =>
    (tables.daily_health_signals ??= []).find((r) => r.user_id === userId && String(r.signal_date) === day);
  return {
    async read(userId, day) {
      const r = find(userId, day);
      if (!r) return null;
      const row: DayFields = {
        mood: (r.mood as string[] | null) ?? null,
        symptoms: (r.symptoms as string[] | null) ?? null,
        discharge: (r.discharge as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        intercourse: Array.isArray(r.intercourse) ? r.intercourse : [],
      };
      return { version: versionOf(r), row };
    },
    async update(userId, day, version, fields) {
      const r = find(userId, day);
      if (!r || versionOf(r) !== version) return false;
      for (const f of DAY_FIELDS) if (f in fields) r[f] = fields[f];
      r.updated_at = new Date().toISOString();
      bump(r);
      return true;
    },
    async create(userId, day, fields) {
      if (find(userId, day)) return false;
      const r: Row = { id: newId(), user_id: userId, signal_date: day, created_at: new Date().toISOString() };
      for (const f of DAY_FIELDS) if (f in fields) r[f] = fields[f];
      tables.daily_health_signals.push(r);
      return true;
    },
  };
}

function appDataStore(tables: Tables): AppDataStore {
  const find = (userId: string, key: string) =>
    (tables.user_app_data ??= []).find((r) => r.user_id === userId && r.key === key);
  return {
    async read(userId, key) {
      const r = find(userId, key);
      return r ? { version: versionOf(r), value: r.value } : null;
    },
    async update(userId, key, version, value) {
      const r = find(userId, key);
      if (!r || versionOf(r) !== version) return false;
      r.value = value;
      r.updated_at = new Date().toISOString();
      bump(r);
      return true;
    },
    async create(userId, key, value) {
      if (find(userId, key)) return false;
      tables.user_app_data.push({ id: newId(), user_id: userId, key, value, created_at: new Date().toISOString() });
      return true;
    },
  };
}

function planStore(tables: Tables): PlanStore {
  const find = (table: string, userId: string) => (tables[table] ??= []).find((r) => r.user_id === userId);
  return {
    async read(table, userId) {
      const r = find(table, userId);
      if (!r) return null;
      return { version: versionOf(r), plan: r.plan, shared: table === 'birth_plans' ? r.shared_with_doctor === true : null };
    },
    async update(table, userId, version, plan, shared) {
      const r = find(table, userId);
      if (!r || versionOf(r) !== version) return false;
      r.plan = JSON.stringify(plan);
      if (table === 'birth_plans' && shared !== undefined) r.shared_with_doctor = shared;
      r.updated_at = new Date().toISOString();
      bump(r);
      return true;
    },
    async create(table, userId, plan, shared) {
      if (find(table, userId)) return false;
      const r: Row = { id: newId(), user_id: userId, plan: JSON.stringify(plan), created_at: new Date().toISOString() };
      if (table === 'birth_plans') r.shared_with_doctor = shared ?? false;
      tables[table].push(r);
      return true;
    },
  };
}

function visitQuestionsStore(tables: Tables): VisitQuestionsStore {
  const rows = () => (tables.visit_questions ??= []);
  const find = (userId: string, appointmentId: string) =>
    rows().find((r) => r.user_id === userId && String(r.appointment_id) === appointmentId);
  const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');
  // As the server's MOVED_CTE: the moved questions that landed on `list`
  // (by id or same text), and asked ones, leave the unscheduled list; an
  // emptied unscheduled list is dropped.
  const takeOffUnscheduled = (userId: string, list: StoredQuestion[], moveIds: string[], nowIso: string) => {
    if (moveIds.length === 0) return;
    const un = find(userId, UNSCHEDULED_VISIT_ID);
    if (!un) return;
    const { ids, texts } = landedOn(list);
    const raw = typeof un.questions === 'string' ? JSON.parse(un.questions) : un.questions;
    const kept = (Array.isArray(raw) ? raw : []).filter((e: { id?: string; text?: string; asked?: unknown }) => {
      const id = e?.id ?? '';
      const moved = moveIds.includes(id) && (ids.includes(id) || texts.includes(norm(e?.text ?? '')));
      return !(moved || e?.asked === true);
    });
    un.questions = JSON.stringify(kept);
    un.updated_at = nowIso;
    bump(un);
    if (kept.length === 0) tables.visit_questions = rows().filter((r) => r !== un);
  };
  return {
    async read(userId, appointmentId) {
      const r = find(userId, appointmentId);
      return r ? { version: versionOf(r), questions: r.questions } : null;
    },
    async update(userId, appointmentId, version, list, moveIds, nowIso) {
      const r = find(userId, appointmentId);
      if (!r || versionOf(r) !== version) return false;
      r.questions = JSON.stringify(list);
      r.updated_at = nowIso;
      bump(r);
      takeOffUnscheduled(userId, list, moveIds, nowIso);
      return true;
    },
    async create(userId, appointmentId, list, moveIds, nowIso) {
      if (find(userId, appointmentId)) return false;
      rows().push({ id: newId(), user_id: userId, appointment_id: appointmentId, questions: JSON.stringify(list), created_at: nowIso, updated_at: nowIso });
      takeOffUnscheduled(userId, list, moveIds, nowIso);
      return true;
    },
  };
}

/**
 * The answer to one merged-save request, as the route in api/_routes/me/
 * would give it; null when `path` is not one of them.
 */
export async function mergedSave(tables: Tables, userId: string, path: string, method: string, body: unknown):
  Promise<{ status: number; body: unknown } | null> {
  const run = async <R, T extends { ok: boolean }>(parsed: R | null, save: (req: R) => Promise<T>) => {
    if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
    if (!parsed) return { status: 400, body: { error: 'Invalid request' } };
    const r = await save(parsed);
    if (!r.ok) return { status: 409, body: { error: 'Busy, try again' } };
    const { ok: _ok, ...out } = r;
    return { status: 200, body: out };
  };
  switch (path) {
    case '/api/me/day-log':
      return run(parseDayLogRequest(body), (req) => saveDayLog(dayLogStore(tables), userId, req, noPause));
    case '/api/me/app-data':
      return run(parseAppDataRequest(body), (req) => saveAppData(appDataStore(tables), userId, req, noPause));
    case '/api/me/plan':
      return run(parsePlanRequest(body), (req) => savePlan(planStore(tables), userId, req, noPause));
    case '/api/me/visit-questions':
      return run(parseAppendRequest(body), (req) => appendVisitQuestions(visitQuestionsStore(tables), userId, req, Date.now(), noPause));
  }
  return null;
}
