import { describe, it, expect } from 'vitest';
import {
  mergeDay, mergeEntries, mergeNotes, mergeTags, neonDayLogStore, parseDayLogRequest, saveDayLog,
  type DayFields, type DayLogStore,
} from './day-log-merge';

const noPause = async () => {};

// In-memory daily_health_signals with the SQL store's guarantees: update
// only at the version read, create only if absent. `afterRead` runs
// another save between a read and its write: the lost-update moment.
function memoryDays(initial: Record<string, DayFields> = {}) {
  const rows = new Map<string, { version: number; row: DayFields }>();
  let v = 1;
  for (const [day, row] of Object.entries(initial)) rows.set(day, { version: v++, row: { ...row } });
  const hooks: { afterRead?: () => Promise<void> | void } = {};
  const stats = { failedUpdates: 0, failedCreates: 0 };
  const store: DayLogStore = {
    async read(_u, day) {
      const r = rows.get(day);
      const snap = r ? { version: String(r.version), row: JSON.parse(JSON.stringify(r.row)) as DayFields } : null;
      await hooks.afterRead?.();
      return snap;
    },
    async update(_u, day, version, fields) {
      const r = rows.get(day);
      if (!r || String(r.version) !== version) { stats.failedUpdates++; return false; }
      r.row = { ...r.row, ...fields };
      r.version = v++;
      return true;
    },
    async create(_u, day, fields) {
      if (rows.has(day)) { stats.failedCreates++; return false; }
      rows.set(day, { version: v++, row: { ...fields } });
      return true;
    },
  };
  return { store, hooks, stats, row: (day: string) => rows.get(day)?.row ?? null };
}

/** Lets exactly two saves read before either writes. */
function bothReadFirst(m: ReturnType<typeof memoryDays>) {
  let waiting = 0;
  let release!: () => void;
  const both = new Promise<void>(r => { release = r; });
  m.hooks.afterRead = async () => {
    if (++waiting === 2) release();
    if (waiting <= 2) await both;
  };
}

const DAY = '2026-12-22';

describe('merge rules', () => {
  it('tags: her ticks and unticks apply, ticks made elsewhere stay', () => {
    expect(mergeTags(['Cramps'], ['Cramps', 'Headache'], ['Cramps', 'Bloating'])).toEqual(['Cramps', 'Bloating', 'Headache']);
    expect(mergeTags(['Cramps', 'Bloating'], ['Bloating'], ['Cramps', 'Bloating', 'Acne'])).toEqual(['Bloating', 'Acne']);
    expect(mergeTags(null, ['sad'], null)).toEqual(['sad']);
  });

  it('notes: one card changes its segment, the rest of the day stays', () => {
    // The pill card ticks "Pill: on-time" on a day the form filled in.
    expect(mergeNotes('Flow: light', 'Flow: light. Pill: on-time', 'Flow: light. BBT: 36.6°C. Sleep: 7.5h'))
      .toBe('Flow: light. BBT: 36.6°C. Sleep: 7.5h. Pill: on-time');
    // A new value for a label replaces the stored one, also if it changed elsewhere.
    expect(mergeNotes('Pill: on-time', 'Pill: late', 'Pill: missed. Felt tired')).toBe('Felt tired. Pill: late');
    // A segment she removed goes; her own words stay apart from structured ones.
    expect(mergeNotes('Flow: light. Felt tired', 'Flow: light', 'Flow: light. Felt tired. Pill: on-time')).toBe('Flow: light. Pill: on-time');
    // "Sleep" and "Sleep quality" are different labels.
    expect(mergeNotes('', 'Sleep: 7h', 'Sleep quality: 4/5')).toBe('Sleep quality: 4/5. Sleep: 7h');
    expect(mergeNotes('Pill: late', '', 'Pill: late')).toBeNull();
  });

  it("her own words are never replaced by an app value that starts the same way (review B1)", () => {
    // The pill card ticks; her note about the pill stays.
    expect(mergeNotes('Flow: light', 'Flow: light. Pill: on-time', 'Flow: light. Pill: forgot it, took it at noon'))
      .toBe('Flow: light. Pill: forgot it, took it at noon. Pill: on-time');
    // The form adds "Sleep: 6h"; her "Sleep: bad night" stays.
    expect(mergeNotes('', 'Sleep: 6h', 'Sleep: bad night, woke at 3'))
      .toBe('Sleep: bad night, woke at 3. Sleep: 6h');
    // An app value still replaces the app value of the same kind.
    expect(mergeNotes('Pill: on-time', 'Pill: late', 'Pill: on-time. Sleep: 7h. Pill: forgot it')).toBe('Sleep: 7h. Pill: forgot it. Pill: late');
  });

  it('keeps her formatting: line breaks, a final full stop, repeated sentences (review F6)', () => {
    // Nothing changed elsewhere: her text exactly as she typed it.
    const typed = 'Felt dizzy.\nTook a rest.\n\nFelt dizzy. Better by noon.';
    expect(mergeNotes('', typed, '')).toBe(typed);
    // Changed on both sides: her line breaks and final full stop survive.
    expect(mergeNotes('Felt dizzy.\nTook a rest.', 'Felt dizzy.\nTook a rest.', 'Felt dizzy.\nTook a rest. Pill: on-time'))
      .toBe('Felt dizzy.\nTook a rest. Pill: on-time');
    expect(mergeNotes('Pill: late', 'Pill: on-time', 'Felt dizzy.\nTook a rest. Pill: late.'))
      .toBe('Felt dizzy.\nTook a rest. Pill: on-time.');
    // A repeated sentence: removing one copy removes one.
    expect(mergeNotes('Cramps. Cramps', 'Cramps', 'Cramps. Cramps. Pill: on-time')).toBe('Cramps. Pill: on-time');
  });

  it('intercourse entries are counted (adding one adds one)', () => {
    const p = { protected: true };
    const u = { protected: false };
    expect(mergeEntries([p], [p, p], [p, u])).toEqual([p, u, p]);
    expect(mergeEntries([p, u], [u], [p, u, p])).toEqual([u, p]);
  });

  it('entries with an id are one entry each: a save sent twice adds it once (review F7)', () => {
    const e1 = { protected: true, id: 'e1' };
    const e2 = { protected: false, id: 'e2' };
    const once = mergeEntries([], [e1], []);
    expect(mergeEntries([], [e1], once)).toEqual([e1]);
    expect(mergeEntries([e1], [e1, e2], [e1, e2])).toEqual([e1, e2]);
    expect(mergeEntries([e1, e2], [e2], [e1, e2, { protected: true }])).toEqual([e2, { protected: true }]);
  });

  it('a stored `{}` (old save of an empty list into jsonb) reads as no entries (review B2)', () => {
    expect(mergeEntries([], [{ protected: true, id: 'x' }], {})).toEqual([{ protected: true, id: 'x' }]);
    expect(parseDayLogRequest({ day: DAY, base: { intercourse: {} }, next: { intercourse: [{ protected: true }] } }))
      .toEqual({ day: DAY, base: { intercourse: [] }, next: { intercourse: [{ protected: true }] } });
  });

  it('discharge: hers if she changed it, else the stored one', () => {
    expect(mergeDay({ discharge: 'none' }, { discharge: 'none' }, { discharge: 'creamy' }).discharge).toBe('creamy');
    expect(mergeDay({ discharge: 'none' }, { discharge: 'sticky' }, { discharge: 'creamy' }).discharge).toBe('sticky');
  });

  it('only the fields she sent are touched', () => {
    expect(mergeDay({ notes: null }, { notes: 'Pill: on-time' }, { notes: 'Flow: heavy', mood: ['sad'] })).toEqual({ notes: 'Flow: heavy. Pill: on-time' });
  });
});

describe('saving a day: two saves at the same moment', () => {
  it('the pill tick and the daily log form saved together: both survive', async () => {
    const m = memoryDays({ [DAY]: { notes: 'Flow: light', mood: null, symptoms: null, discharge: null } });
    bothReadFirst(m);
    const [a, b] = await Promise.all([
      saveDayLog(m.store, 'u1', { day: DAY, base: { notes: 'Flow: light' }, next: { notes: 'Flow: light. Pill: on-time' } }, noPause),
      saveDayLog(m.store, 'u1', {
        day: DAY,
        base: { notes: 'Flow: light', mood: null, symptoms: null, discharge: null },
        next: { notes: 'Flow: light. Sleep: 7h', mood: ['happy'], symptoms: ['Cramps'], discharge: null },
      }, noPause),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(m.stats.failedUpdates).toBe(1);
    const row = m.row(DAY)!;
    expect(row.notes!.split('. ').sort()).toEqual(['Flow: light', 'Pill: on-time', 'Sleep: 7h']);
    expect(row.mood).toEqual(['happy']);
    expect(row.symptoms).toEqual(['Cramps']);
  });

  it('a form opened before the pill tick does not drop it when saved later', async () => {
    const m = memoryDays({ [DAY]: { notes: 'Flow: light. Pill: on-time', mood: null, symptoms: null } });
    // The form loaded "Flow: light" (before the tick), she adds a symptom.
    await saveDayLog(m.store, 'u1', {
      day: DAY,
      base: { notes: 'Flow: light', mood: null, symptoms: null },
      next: { notes: 'Flow: light', mood: null, symptoms: ['Headache'] },
    }, noPause);
    expect(m.row(DAY)).toMatchObject({ notes: 'Flow: light. Pill: on-time', symptoms: ['Headache'] });
  });

  it('two quick calendar taps that land out of order: both ticks are kept', async () => {
    const m = memoryDays({ [DAY]: { symptoms: [] } });
    // Tap 1: [] -> [Cramps]; tap 2: [Cramps] -> [Cramps, Acne]. Tap 2 arrives first.
    await saveDayLog(m.store, 'u1', { day: DAY, base: { symptoms: ['Cramps'] }, next: { symptoms: ['Cramps', 'Acne'] } }, noPause);
    await saveDayLog(m.store, 'u1', { day: DAY, base: { symptoms: [] }, next: { symptoms: ['Cramps'] } }, noPause);
    expect(m.row(DAY)!.symptoms!.slice().sort()).toEqual(['Acne', 'Cramps']);
  });

  it('two first saves of an empty day (phone + laptop): the loser merges into the winner', async () => {
    const m = memoryDays({});
    bothReadFirst(m);
    const [a, b] = await Promise.all([
      saveDayLog(m.store, 'u1', { day: DAY, base: null, next: { mood: ['sad'], notes: 'BBT: 36.5°C' } }, noPause),
      saveDayLog(m.store, 'u1', { day: DAY, base: null, next: { mood: ['anxious'], notes: 'Pill: on-time' } }, noPause),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(m.stats.failedCreates).toBe(1);
    expect(m.row(DAY)!.mood!.slice().sort()).toEqual(['anxious', 'sad']);
    expect(m.row(DAY)!.notes!.split('. ').sort()).toEqual(['BBT: 36.5°C', 'Pill: on-time']);
  });

  it('an old offline-queued log (no base) only adds, never wipes the day', async () => {
    const m = memoryDays({ [DAY]: { mood: ['happy'], notes: 'Pill: on-time. Sleep: 8h' } });
    await saveDayLog(m.store, 'u1', { day: DAY, base: null, next: { mood: ['tired'], notes: 'Flow: medium' } }, noPause);
    expect(m.row(DAY)).toMatchObject({ mood: ['happy', 'tired'], notes: 'Pill: on-time. Sleep: 8h. Flow: medium' });
  });

  it('gives up with a conflict after repeated collisions (nothing half-written)', async () => {
    const m = memoryDays({ [DAY]: { notes: 'x' } });
    m.store.update = async () => false;
    const r = await saveDayLog(m.store, 'u1', { day: DAY, base: { notes: 'x' }, next: { notes: 'x. y' } }, noPause);
    expect(r).toEqual({ ok: false, error: 'conflict' });
    expect(m.row(DAY)!.notes).toBe('x');
  });

  it('a save that changes nothing writes nothing', async () => {
    const m = memoryDays({ [DAY]: { notes: 'Pill: on-time', mood: ['sad'] } });
    let writes = 0;
    const upd = m.store.update;
    m.store.update = async (...a) => { writes++; return upd(...a); };
    const r = await saveDayLog(m.store, 'u1', { day: DAY, base: { mood: [] }, next: { mood: ['sad'] } }, noPause);
    expect(r.ok && !r.changed).toBe(true);
    expect(writes).toBe(0);
  });
});

describe('request validation', () => {
  it('accepts a day log and rejects junk', () => {
    expect(parseDayLogRequest({ day: DAY, base: null, next: { mood: ['sad'] } })).toEqual({ day: DAY, base: null, next: { mood: ['sad'] } });
    expect(parseDayLogRequest({ day: '22.12.2026', next: { mood: ['sad'] } })).toBeNull();
    expect(parseDayLogRequest({ day: DAY, next: {} })).toBeNull();
    expect(parseDayLogRequest({ day: DAY, next: { mood: 'sad' } })).toBeNull();
    expect(parseDayLogRequest({ day: DAY, next: { notes: 'x'.repeat(5000) } })).toBeNull();
    expect(parseDayLogRequest({ day: DAY, next: { intercourse: ['yes'] } })).toBeNull();
    expect(parseDayLogRequest({ day: DAY, next: { intercourse: {} } })).toEqual({ day: DAY, base: null, next: { intercourse: [] } });
    // Unknown fields (user_id!) are ignored, never written.
    expect(parseDayLogRequest({ day: DAY, next: { notes: 'a', user_id: 'someone' } })).toEqual({ day: DAY, base: null, next: { notes: 'a' } });
  });
});

describe('SQL store', () => {
  it('scopes every statement to the session user and checks the version', async () => {
    const calls: Array<{ text: string; params: unknown[] }> = [];
    const sql = { query: async (text: string, params: unknown[]) => { calls.push({ text, params }); return [{ id: 'r1' }]; } };
    const s = neonDayLogStore(sql);
    await s.update('u1', DAY, '42', { notes: 'a', intercourse: [{ protected: true }] });
    expect(calls[0].text).toMatch(/WHERE user_id = \$1 AND signal_date = \$2 AND xmin::text = \$3/);
    expect(calls[0].params).toEqual(['u1', DAY, '42', 'a', '[{"protected":true}]']);
    await s.create('u1', DAY, { mood: ['sad'] });
    expect(calls[1].text).toMatch(/ON CONFLICT \(user_id, signal_date\) DO NOTHING/);
    expect(calls[1].params).toEqual(['u1', DAY, ['sad']]);
  });
});
