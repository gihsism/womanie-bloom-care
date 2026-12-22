import { describe, it, expect, vi } from 'vitest';
import {
  mergeIvfPlan, neonPlanStore, parsePlanRequest, savePlan, triggerColumns,
  type PlanStore, type PlanTable,
} from './plan-merge';

// QA 2026-12-22 lost updates, items 3 (birth plan) and 4 (IVF plan).

const T1 = '2026-12-20T20:30:00.000Z';
const T2 = '2026-12-21T21:00:00.000Z';
const T3 = '2026-12-21T22:15:00.000Z';
const ZH = 'Europe/Zurich';

const ivf = (o: Record<string, unknown> = {}) => ({
  v: 1, downregStart: null, stimStart: '2026-12-10', scans: ['2026-12-14'], triggerAt: T1, triggerTz: ZH,
  retrieval: '2026-12-22', transfer: null, testDate: null, ...o,
});

/** In-memory stand-in for the two tables with a row version like xmin. */
function memStore() {
  const rows = new Map<string, { version: number; plan: unknown; shared: boolean; trigger_at: string | null; trigger_timezone: string | null; user_id: string }>();
  const k = (t: PlanTable, u: string) => `${t}:${u}`;
  let before: (() => void) | null = null;
  const store: PlanStore = {
    async read(t, u) {
      const r = rows.get(k(t, u));
      const out = r ? { version: String(r.version), plan: r.plan, shared: t === 'birth_plans' ? r.shared : null } : null;
      const hook = before; before = null; hook?.(); // another save lands between our read and our write
      return out;
    },
    async update(t, u, version, plan, shared) {
      const r = rows.get(k(t, u));
      if (!r || String(r.version) !== version) return false;
      r.version++; r.plan = plan;
      if (shared !== undefined) r.shared = shared;
      if (t === 'ivf_plans') Object.assign(r, triggerColumns(plan));
      return true;
    },
    async create(t, u, plan, shared) {
      if (rows.has(k(t, u))) return false;
      rows.set(k(t, u), { version: 1, plan, shared: shared ?? false, user_id: u, ...triggerColumns(plan) });
      return true;
    },
  };
  return {
    store, rows,
    get: (t: PlanTable, u = 'u1') => rows.get(k(t, u)),
    put: (t: PlanTable, plan: unknown, shared = false, u = 'u1') => {
      const r = rows.get(k(t, u));
      rows.set(k(t, u), { version: (r?.version ?? 0) + 1, plan, shared, user_id: u, ...triggerColumns(plan as Record<string, unknown>) });
    },
    interleave: (fn: () => void) => { before = fn; },
  };
}
const noPause = async () => {};

describe('IVF plan: the trigger time', () => {
  it('a stale tab saving a date never overwrites a newer trigger time (and the push column keeps it)', async () => {
    const m = memStore();
    const stale = ivf(); // tab A loaded the plan with T1
    m.put('ivf_plans', ivf({ triggerAt: T2 })); // tab B then moved the trigger to T2
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base: stale, value: { ...stale, transfer: '2026-12-27' } }, noPause);
    expect(r).toMatchObject({ ok: true, triggerKept: false });
    expect(m.get('ivf_plans')!.plan).toMatchObject({ triggerAt: T2, triggerTz: ZH, transfer: '2026-12-27' });
    expect(m.get('ivf_plans')!.trigger_at).toBe(T2);
  });

  it('a stale tab setting its own trigger time keeps the newer stored one and says so', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ triggerAt: T2 }));
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ triggerAt: T3 }) }, noPause);
    expect(r).toMatchObject({ ok: true, triggerKept: true, plan: { triggerAt: T2 } });
    expect(m.get('ivf_plans')!.trigger_at).toBe(T2);
  });

  it('a stale tab clearing the trigger time does not clear a newer one', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ triggerAt: T2 }));
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ triggerAt: null, triggerTz: null }) }, noPause);
    expect(r).toMatchObject({ ok: true, triggerKept: true });
    expect(m.get('ivf_plans')!.trigger_at).toBe(T2);
  });

  it('a tab that saw the current time can move or clear it, and trigger_at follows the plan', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ triggerAt: T2 }));
    await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf({ triggerAt: T2 }), value: ivf({ triggerAt: T3, triggerTz: 'Europe/London' }) }, noPause);
    expect(m.get('ivf_plans')).toMatchObject({ trigger_at: T3, trigger_timezone: 'Europe/London' });
    await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf({ triggerAt: T3, triggerTz: 'Europe/London' }), value: ivf({ triggerAt: null, triggerTz: null }) }, noPause);
    expect(m.get('ivf_plans')).toMatchObject({ trigger_at: null, trigger_timezone: null });
    expect(m.get('ivf_plans')!.plan).toMatchObject({ triggerAt: null, triggerTz: null });
  });

  it('without a base, a stored trigger time is kept; with none stored, hers is taken', () => {
    expect(mergeIvfPlan(undefined, ivf({ triggerAt: T3 }), ivf({ triggerAt: T2 }))).toMatchObject({ triggerKept: true, plan: { triggerAt: T2 } });
    expect(mergeIvfPlan(undefined, ivf({ triggerAt: T3 }), ivf({ triggerAt: null, triggerTz: null }))).toMatchObject({ triggerKept: false, plan: { triggerAt: T3 } });
    // Not seen here and not cleared on purpose: the stored time stays, and she is told.
    expect(mergeIvfPlan(undefined, ivf({ triggerAt: null, triggerTz: null }), ivf({ triggerAt: T2 }))).toMatchObject({ triggerKept: true, plan: { triggerAt: T2 } });
  });

  it('without a base, an empty date in hers never clears a date saved elsewhere', () => {
    const r = mergeIvfPlan(undefined, ivf({ stimStart: null, transfer: '2026-12-27' }), ivf({ retrieval: '2026-12-22' }));
    expect(r.plan).toMatchObject({ stimStart: '2026-12-10', retrieval: '2026-12-22', transfer: '2026-12-27' });
  });

  // Review 2026-12-22 B1: a clear from a device whose account read failed
  // (no base) was refused silently, and the reminder still fired.
  it('a clear of the time she saw applies even without a base, while that time is still stored', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ triggerAt: T2 }));
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', value: ivf({ triggerAt: null, triggerTz: null }), clearedTriggerAt: T2 }, noPause);
    expect(r).toMatchObject({ ok: true, triggerKept: false, plan: { triggerAt: null } });
    expect(m.get('ivf_plans')).toMatchObject({ trigger_at: null, trigger_timezone: null });
  });

  it('a clear of a time that was moved elsewhere since keeps the newer time and says so', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ triggerAt: T3 }));
    for (const base of [undefined, ivf({ triggerAt: T2 })]) {
      const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base, value: ivf({ triggerAt: null, triggerTz: null }), clearedTriggerAt: T2 }, noPause);
      expect(r).toMatchObject({ ok: true, triggerKept: true, plan: { triggerAt: T3 } });
      expect(m.get('ivf_plans')!.trigger_at).toBe(T3);
    }
  });

  it('an old row with a time but no zone: her move is applied, not taken for a change elsewhere', async () => {
    const m = memStore();
    m.put('ivf_plans', { v: 1, triggerAt: T1 });
    // The app read that row with the default zone filled in (parseIvfPlan).
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf({ stimStart: null }), value: ivf({ stimStart: null, triggerAt: T2 }) }, noPause);
    expect(r).toMatchObject({ ok: true, triggerKept: false });
    expect(m.get('ivf_plans')).toMatchObject({ trigger_at: T2, trigger_timezone: ZH });
  });

  it("'' reads as not filled in: never clears a stored date or time without a base", () => {
    const r = mergeIvfPlan(undefined, ivf({ stimStart: '', triggerAt: '', triggerTz: '' }), ivf({ triggerAt: T2 }));
    expect(r.plan).toMatchObject({ stimStart: '2026-12-10', triggerAt: T2 });
  });

  it('the same instant written differently is not a conflict', () => {
    const r = mergeIvfPlan(ivf(), ivf({ triggerAt: '2026-12-20T21:30:00+01:00', stimStart: '2026-12-11' }), ivf());
    expect(r.triggerKept).toBe(false);
    expect(r.plan.stimStart).toBe('2026-12-11');
  });

  it('a trigger time saved in the moment between her read and her write is not overwritten (retry re-merges)', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf());
    m.interleave(() => m.put('ivf_plans', ivf({ triggerAt: T2 })));
    const pause = vi.fn(noPause);
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ testDate: '2027-01-02' }) }, pause);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(true);
    expect(m.get('ivf_plans')!.plan).toMatchObject({ triggerAt: T2, testDate: '2027-01-02' });
    expect(m.get('ivf_plans')!.trigger_at).toBe(T2);
  });
});

describe('IVF plan: dates', () => {
  it('dates and scans changed on two devices are both kept (scans sorted, no repeats)', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf({ scans: ['2026-12-14', '2026-12-16'], retrieval: '2026-12-23' }));
    await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ scans: ['2026-12-12', '2026-12-14'], transfer: '2026-12-28' }) }, noPause);
    expect(m.get('ivf_plans')!.plan).toMatchObject({ scans: ['2026-12-12', '2026-12-14', '2026-12-16'], retrieval: '2026-12-23', transfer: '2026-12-28' });
  });

  it('a first save creates the row; two first saves at once both land', async () => {
    const m = memStore();
    m.interleave(() => m.put('ivf_plans', ivf({ triggerAt: T2, stimStart: null })));
    const r = await savePlan(m.store, 'u1', { table: 'ivf_plans', value: ivf({ triggerAt: null, triggerTz: null, transfer: '2026-12-29' }) }, noPause);
    expect(r).toMatchObject({ ok: true, created: false });
    expect(m.get('ivf_plans')!.plan).toMatchObject({ triggerAt: T2, transfer: '2026-12-29', stimStart: '2026-12-10' });
    const fresh = memStore();
    const c = await savePlan(fresh.store, 'u2', { table: 'ivf_plans', value: ivf() }, noPause);
    expect(c).toMatchObject({ ok: true, created: true });
    expect(fresh.get('ivf_plans', 'u2')).toMatchObject({ trigger_at: T1, trigger_timezone: ZH, user_id: 'u2' });
  });

  it('reads a plan stored as a JSON string by older saves', async () => {
    const m = memStore();
    m.put('ivf_plans', JSON.stringify(ivf({ triggerAt: T2 })));
    m.get('ivf_plans')!.trigger_at = T2;
    await savePlan(m.store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ testDate: '2027-01-03' }) }, noPause);
    expect(m.get('ivf_plans')!.plan).toMatchObject({ triggerAt: T2, testDate: '2027-01-03' });
  });

  it('gives up with a conflict when the row keeps changing', async () => {
    const m = memStore();
    m.put('ivf_plans', ivf());
    const store: PlanStore = { ...m.store, update: async () => false };
    expect(await savePlan(store, 'u1', { table: 'ivf_plans', base: ivf(), value: ivf({ testDate: '2027-01-03' }) }, noPause)).toEqual({ ok: false, error: 'conflict' });
  });
});

describe('birth plan', () => {
  const bp = (choices: Record<string, string[]>, notes: Record<string, string> = {}) => ({ v: 1, choices, notes });

  it('wishes ticked and notes written on two devices are both kept', async () => {
    const m = memStore();
    const base = bp({ pain: ['water'] }, { pain: 'Warm water first' });
    m.put('birth_plans', bp({ pain: ['water', 'gas'] }, { pain: 'Warm water first', feeding: 'Skin to skin' }));
    await savePlan(m.store, 'u1', { table: 'birth_plans', base, value: bp({ pain: ['water'], environment: ['dim'] }, { pain: 'Warm water, then see' }), shared: false, baseShared: false }, noPause);
    expect(m.get('birth_plans')!.plan).toEqual(bp({ pain: ['water', 'gas'], environment: ['dim'] }, { pain: 'Warm water, then see', feeding: 'Skin to skin' }));
  });

  it("without a base, an empty note ('') or null never clears a note saved elsewhere", async () => {
    const m = memStore();
    m.put('birth_plans', bp({ pain: ['water'] }, { pain: 'Ask about TENS' }));
    await savePlan(m.store, 'u1', { table: 'birth_plans', value: { v: 1, choices: {}, notes: { pain: '', feeding: null } }, shared: false }, noPause);
    expect(m.get('birth_plans')!.plan).toEqual(bp({ pain: ['water'] }, { pain: 'Ask about TENS' }));
  });

  it('a stale tab never re-shares a plan she unshared elsewhere; unsharing always applies', async () => {
    const m = memStore();
    m.put('birth_plans', bp({}), false);
    await savePlan(m.store, 'u1', { table: 'birth_plans', base: bp({}), value: bp({ pain: ['water'] }), shared: true, baseShared: true }, noPause);
    expect(m.get('birth_plans')!.shared).toBe(false);
    await savePlan(m.store, 'u1', { table: 'birth_plans', value: bp({}), shared: true }, noPause); // no base: sharing not applied
    expect(m.get('birth_plans')!.shared).toBe(false);
    m.put('birth_plans', bp({}), true);
    await savePlan(m.store, 'u1', { table: 'birth_plans', value: bp({}), shared: false }, noPause); // no base: unsharing applied
    expect(m.get('birth_plans')!.shared).toBe(false);
    m.put('birth_plans', bp({}), false);
    await savePlan(m.store, 'u1', { table: 'birth_plans', base: bp({}), value: bp({}), shared: true, baseShared: false }, noPause);
    expect(m.get('birth_plans')!.shared).toBe(true);
  });

  it('another user’s row is never touched', async () => {
    const m = memStore();
    m.put('birth_plans', bp({ pain: ['gas'] }), true, 'other');
    await savePlan(m.store, 'u1', { table: 'birth_plans', value: bp({ pain: ['water'] }), shared: false }, noPause);
    expect(m.get('birth_plans', 'other')).toMatchObject({ plan: bp({ pain: ['gas'] }), shared: true });
    expect(m.get('birth_plans', 'u1')).toMatchObject({ plan: bp({ pain: ['water'] }), shared: false });
  });
});

describe('request and SQL', () => {
  it('validates the body; a user_id in it is ignored', () => {
    expect(parsePlanRequest({ table: 'ivf_plans', value: ivf(), user_id: 'evil' })).toEqual({ table: 'ivf_plans', value: ivf(), base: undefined });
    expect(parsePlanRequest({ table: 'profiles', value: {} })).toBeNull();
    expect(parsePlanRequest({ table: 'ivf_plans', value: [] })).toBeNull();
    expect(parsePlanRequest({ table: 'ivf_plans', value: {}, base: 'x' })).toBeNull();
    expect(parsePlanRequest({ table: 'birth_plans', value: {}, base: null, shared: true, baseShared: 'yes' })).toEqual({ table: 'birth_plans', value: {}, base: undefined, shared: true, baseShared: undefined });
    expect(parsePlanRequest({ table: 'ivf_plans', value: { x: 'y'.repeat(140_000) } })).toBeNull();
    expect(parsePlanRequest({ table: 'ivf_plans', value: {}, clearedTriggerAt: T2 })).toMatchObject({ clearedTriggerAt: T2 });
    expect(parsePlanRequest({ table: 'ivf_plans', value: {}, clearedTriggerAt: 'soon' })).not.toHaveProperty('clearedTriggerAt');
    expect(parsePlanRequest({ table: 'birth_plans', value: {}, clearedTriggerAt: T2 })).not.toHaveProperty('clearedTriggerAt');
  });

  it('scopes every statement to the session user and writes trigger_at from the plan with the version check', async () => {
    const query = vi.fn(async (_t: string, _p: unknown[]) => [{ id: 'r1' }]);
    const s = neonPlanStore({ query });
    await s.update('ivf_plans', 'u1', '123', ivf({ triggerAt: T2 }), undefined);
    const [text, params] = query.mock.calls[0];
    expect(text).toMatch(/WHERE user_id = \$1 AND xmin::text = \$2/);
    expect(params).toEqual(['u1', '123', JSON.stringify(ivf({ triggerAt: T2 })), T2, ZH]);
    await s.read('birth_plans', 'u1');
    expect(query.mock.calls[1][0]).toMatch(/FROM birth_plans WHERE user_id = \$1/);
    await s.create('birth_plans', 'u1', {}, undefined);
    expect(query.mock.calls[2][0]).toMatch(/ON CONFLICT \(user_id\) DO NOTHING/);
    expect(query.mock.calls[2][1]).toEqual(['u1', '{}', false]);
  });

  it('an invalid trigger zone falls back to Europe/Zurich; a broken time clears both columns', () => {
    expect(triggerColumns({ triggerAt: T1, triggerTz: 'Mars/Base' })).toEqual({ trigger_at: T1, trigger_timezone: ZH });
    expect(triggerColumns({ triggerAt: 'soon', triggerTz: ZH })).toEqual({ trigger_at: null, trigger_timezone: null });
  });
});
