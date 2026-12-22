// Saving her IVF plan (ivf_plans, migration 022) or birth plan (birth_plans,
// migration 020) without losing what another tab or device saved.
//
// Before, each save upserted the whole `plan` object (last write wins). A
// stale tab that saved one date replaced everything saved elsewhere since,
// and for the IVF plan that included the trigger-shot time, which the push
// reminder reads from ivf_plans.trigger_at (api/_lib/push-run.ts).
//
// Now the app sends `base` (the plan as it last saw it in her account) with
// its new plan, and the merge runs here on the row as stored (merge3.ts):
// her change is applied on top of whatever was saved elsewhere, field by
// field (dates, scan days, ticked wishes, section notes). The write is a
// compare-and-swap on the row version (Postgres xmin), retried on a
// collision; a first save creates the row (ON CONFLICT DO NOTHING, the
// loser merges into the winner). QA 2026-12-22 lost updates, items 3 and 4.
//
// IVF trigger time (triggerAt + triggerTz, one unit):
// - only she changed it: hers; only the other side changed it: theirs;
// - BOTH changed it to different times, or this device does not know what
//   it last saw: the STORED time is kept and the answer says so
//   (`triggerKept`), so a stale tab can never move a newer trigger time,
//   and with it the reminder. The exception is a plan with no trigger time
//   stored yet: then hers is the only one there is.
// Without a base, an empty field in her plan never clears one stored.
// trigger_at and trigger_timezone are always derived here from the merged
// plan, so the push time always matches the plan she sees.
//
// Birth plan "show in my doctor's chart" (shared_with_doctor): her change
// wins only if she changed it; a stale tab never re-shares a plan she
// unshared elsewhere. Without a base, only "not shared" is applied.
//
// No new table or column. Rows are always the session user's (user_id from
// the session, never from the body), as /api/db scopes both tables.

import { merge3, sameJson } from './merge3.js';
import { parseStoredValue } from './app-data-merge.js';
import { jitter } from './visit-questions-append.js';

const MAX_ATTEMPTS = 5;
export const MAX_PLAN_BYTES = 64 * 1024;
export const DEFAULT_IVF_TZ = 'Europe/Zurich';
const MAX_IVF_SCANS = 10;

export type PlanTable = 'ivf_plans' | 'birth_plans';
export const PLAN_TABLES: ReadonlySet<PlanTable> = new Set<PlanTable>(['ivf_plans', 'birth_plans']);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export interface PlanRow { version: string; plan: unknown; shared: boolean | null }

export interface PlanStore {
  read(table: PlanTable, userId: string): Promise<PlanRow | null>;
  /** Writes only if the row is still at `version`; false if it changed meanwhile. */
  update(table: PlanTable, userId: string, version: string, plan: Obj, shared: boolean | undefined): Promise<boolean>;
  /** Creates the row; false if it exists by now. */
  create(table: PlanTable, userId: string, plan: Obj, shared: boolean | undefined): Promise<boolean>;
}

export interface PlanSaveRequest {
  table: PlanTable;
  /** The plan as this device last saw it in her account; undefined = unknown. */
  base?: Obj;
  value: Obj;
  /**
   * IVF only: the trigger time she saw when she tapped "clear". The clear
   * is applied only while that is still the stored time, with or without
   * a base (review 2026-12-22: a clear from a device whose account read
   * failed was refused silently and the reminder still fired).
   */
  clearedTriggerAt?: string;
  /** Birth plan only. */
  shared?: boolean;
  baseShared?: boolean;
}

export type PlanSaveResult =
  | { ok: true; plan: Obj; shared?: boolean; merged: boolean; created: boolean; triggerKept: boolean }
  | { ok: false; error: 'conflict' };

/** A stored plan (object, JSON string from older saves, or garbage) as an object. */
export function storedPlan(raw: unknown): Obj {
  const v = parseStoredValue(raw);
  return isObj(v) ? v : {};
}

const TRIGGER_KEYS = ['triggerAt', 'triggerTz'] as const;
/**
 * The trigger unit of a plan. An empty or broken time reads as none, and a
 * time without a valid zone reads in the default zone, the way the app
 * reads it (parseIvfPlan), so an old row with a time but no zone is not
 * mistaken for a change made elsewhere.
 */
function triggerOf(p: Obj | undefined) {
  if (!p) return undefined;
  const at = typeof p.triggerAt === 'string' && p.triggerAt.trim() && !Number.isNaN(Date.parse(p.triggerAt)) ? p.triggerAt : null;
  return { at, tz: at ? (isValidTimeZone(p.triggerTz) ? p.triggerTz : DEFAULT_IVF_TZ) : null };
}
const sameInstant = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && !Number.isNaN(Date.parse(a)) && Date.parse(a) === Date.parse(b));
const sameTrigger = (a: { at: string | null; tz: string | null }, b: { at: string | null; tz: string | null }) =>
  sameInstant(a.at, b.at) && (a.at === null || a.tz === b.tz);
function withoutTrigger(p: Obj | undefined): Obj | undefined {
  if (!p) return p;
  const out = { ...p };
  for (const k of TRIGGER_KEYS) delete out[k];
  return out;
}

/**
 * Without a base (this device saw no plan in her account, e.g. it opened
 * before another device's first save), an empty field in hers means "not
 * filled in here", never "delete": a date saved elsewhere stays.
 */
function withoutNulls(p: Obj): Obj {
  // Nested too: an empty birth-plan note ({ notes: { pain: '' } }) is not a delete either.
  return Object.fromEntries(Object.entries(p)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => [k, isObj(v) ? withoutNulls(v) : v]));
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** The push columns for a plan: trigger_at (UTC ISO) and the zone she typed it in. */
export function triggerColumns(plan: Obj): { trigger_at: string | null; trigger_timezone: string | null } {
  const at = typeof plan.triggerAt === 'string' && !Number.isNaN(Date.parse(plan.triggerAt))
    ? new Date(plan.triggerAt).toISOString() : null;
  if (!at) return { trigger_at: null, trigger_timezone: null };
  return { trigger_at: at, trigger_timezone: isValidTimeZone(plan.triggerTz) ? plan.triggerTz : DEFAULT_IVF_TZ };
}

/** Merges an IVF plan. The trigger time is one unit and a stale side never moves a stored one. */
export function mergeIvfPlan(base: Obj | undefined, mine: Obj, theirs: Obj, clearedTriggerAt?: string): { plan: Obj; triggerKept: boolean } {
  const rest = merge3(withoutTrigger(base), withoutTrigger(base ? mine : withoutNulls(mine)), withoutTrigger(theirs)) as Obj;
  const b = triggerOf(base);
  const m = triggerOf(mine)!;
  const t = triggerOf(theirs)!;
  let trigger = m;
  let triggerKept = false;
  if (sameTrigger(m, t)) trigger = t;
  else if (m.at === null && clearedTriggerAt) {
    // She cleared the time she saw: applied while that is still the stored
    // time; a time set or moved elsewhere since stays, and she is told.
    if (sameInstant(clearedTriggerAt, t.at)) trigger = m;
    else { trigger = t; triggerKept = true; }
  }
  else if (b && sameTrigger(m, b)) trigger = t; // She did not touch it here.
  else if (b && sameTrigger(t, b)) trigger = m; // Nobody else touched it.
  else if (t.at === null && !b) trigger = m; // Nothing stored yet, and nothing known to have been cleared.
  else { trigger = t; triggerKept = true; } // Both changed it, or unknown base: the stored time stays, and she is told.
  const plan: Obj = { ...rest };
  if (trigger.at !== null) { plan.triggerAt = trigger.at; plan.triggerTz = trigger.tz; }
  else { plan.triggerAt = null; plan.triggerTz = null; }
  // A merge of two scan lists can come out unsorted or long; keep the shape the app reads.
  if (Array.isArray(plan.scans)) {
    plan.scans = [...new Set(plan.scans.filter((s): s is string => typeof s === 'string'))].sort().slice(0, MAX_IVF_SCANS);
  }
  return { plan, triggerKept };
}

function mergeShared(base: boolean | undefined, mine: boolean | undefined, theirs: boolean): boolean {
  if (mine === undefined) return theirs;
  if (base === undefined) return mine === false ? false : theirs;
  return mine === base ? theirs : mine;
}

export async function savePlan(
  store: PlanStore,
  userId: string,
  req: PlanSaveRequest,
  pause: () => Promise<void> = jitter,
): Promise<PlanSaveResult> {
  const ivf = req.table === 'ivf_plans';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await pause();
    const row = await store.read(req.table, userId);
    if (!row) {
      const plan = ivf ? mergeIvfPlan(undefined, req.value, {}).plan : req.value;
      const shared = ivf ? undefined : req.shared ?? false;
      if (await store.create(req.table, userId, plan, shared)) {
        return { ok: true, plan, ...(ivf ? {} : { shared }), merged: false, created: true, triggerKept: false };
      }
      continue; // Created by another save meanwhile: merge into that one.
    }
    const theirs = storedPlan(row.plan);
    let plan: Obj;
    let triggerKept = false;
    if (ivf) ({ plan, triggerKept } = mergeIvfPlan(req.base, req.value, theirs, req.clearedTriggerAt));
    else plan = merge3(req.base, req.base ? req.value : withoutNulls(req.value), theirs) as Obj;
    const storedShared = row.shared === true;
    const shared = ivf ? undefined : mergeShared(req.baseShared, req.shared, storedShared);
    const merged = !sameJson(plan, req.value) || (!ivf && shared !== req.shared && req.shared !== undefined);
    const out = { ok: true as const, plan, ...(ivf ? {} : { shared }), merged, created: false, triggerKept };
    if (sameJson(plan, theirs) && (ivf || shared === storedShared)) return out; // Already so.
    if (await store.update(req.table, userId, row.version, plan, shared)) return out;
  }
  return { ok: false, error: 'conflict' };
}

/** Validates the request body; null when it is not one. */
export function parsePlanRequest(body: unknown): PlanSaveRequest | null {
  if (!isObj(body)) return null;
  const table = body.table;
  if (typeof table !== 'string' || !PLAN_TABLES.has(table as PlanTable)) return null;
  if (!isObj(body.value)) return null;
  if (body.base !== undefined && body.base !== null && !isObj(body.base)) return null;
  let size = 0;
  try { size = JSON.stringify(body.value).length + (body.base ? JSON.stringify(body.base).length : 0); } catch { return null; }
  if (size > MAX_PLAN_BYTES * 2) return null;
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
  const out: PlanSaveRequest = { table: table as PlanTable, value: body.value, base: isObj(body.base) ? body.base : undefined };
  if (table === 'birth_plans') { out.shared = bool(body.shared); out.baseShared = bool(body.baseShared); }
  if (table === 'ivf_plans' && typeof body.clearedTriggerAt === 'string' && body.clearedTriggerAt.length <= 40
    && !Number.isNaN(Date.parse(body.clearedTriggerAt))) out.clearedTriggerAt = body.clearedTriggerAt;
  return out;
}

type Sql = { query: (text: string, params: unknown[]) => Promise<unknown> };
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : []) as Array<Record<string, unknown>>;

export function neonPlanStore(sql: Sql): PlanStore {
  return {
    async read(table, userId) {
      const extra = table === 'birth_plans' ? ', shared_with_doctor AS shared' : ', NULL::boolean AS shared';
      const rows = rowsOf(await sql.query(
        `SELECT xmin::text AS version, plan${extra} FROM ${table} WHERE user_id = $1`,
        [userId],
      ));
      const r = rows[0];
      return r ? { version: String(r.version), plan: r.plan, shared: typeof r.shared === 'boolean' ? r.shared : null } : null;
    },
    async update(table, userId, version, plan, shared) {
      // xmin changes with every write to the row: a save that came in after
      // our read makes this match nothing, and the merge runs again.
      const rows = table === 'ivf_plans'
        ? rowsOf(await sql.query(
          `UPDATE ivf_plans SET plan = $3::jsonb, trigger_at = $4::timestamptz, trigger_timezone = $5, updated_at = now()
            WHERE user_id = $1 AND xmin::text = $2 RETURNING id`,
          [userId, version, JSON.stringify(plan), triggerColumns(plan).trigger_at, triggerColumns(plan).trigger_timezone],
        ))
        : rowsOf(await sql.query(
          `UPDATE birth_plans SET plan = $3::jsonb, shared_with_doctor = COALESCE($4::boolean, shared_with_doctor), updated_at = now()
            WHERE user_id = $1 AND xmin::text = $2 RETURNING id`,
          [userId, version, JSON.stringify(plan), shared ?? null],
        ));
      return rows.length > 0;
    },
    async create(table, userId, plan, shared) {
      const rows = table === 'ivf_plans'
        ? rowsOf(await sql.query(
          `INSERT INTO ivf_plans (user_id, plan, trigger_at, trigger_timezone) VALUES ($1, $2::jsonb, $3::timestamptz, $4)
           ON CONFLICT (user_id) DO NOTHING RETURNING id`,
          [userId, JSON.stringify(plan), triggerColumns(plan).trigger_at, triggerColumns(plan).trigger_timezone],
        ))
        : rowsOf(await sql.query(
          `INSERT INTO birth_plans (user_id, plan, shared_with_doctor) VALUES ($1, $2::jsonb, $3::boolean)
           ON CONFLICT (user_id) DO NOTHING RETURNING id`,
          [userId, JSON.stringify(plan), shared ?? false],
        ));
      return rows.length > 0;
    },
  };
}
