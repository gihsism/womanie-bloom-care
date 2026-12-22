import { describe, it, expect } from 'vitest';
import { neonAppDataStore, parseAppDataRequest, saveAppData, type AppDataStore } from './app-data-merge';

const noPause = async () => {};

// In-memory user_app_data with the SQL store's guarantees (update only at
// the version read, create only if absent). `afterRead` lets a test run
// another save between a read and its write.
function memoryAppData(initial: Record<string, unknown> = {}) {
  const rows = new Map<string, { version: number; value: unknown }>();
  let v = 1;
  for (const [k, value] of Object.entries(initial)) rows.set(k, { version: v++, value });
  const hooks: { afterRead?: () => Promise<void> | void } = {};
  const stats = { failedUpdates: 0, failedCreates: 0, writes: 0 };
  const store: AppDataStore = {
    async read(_u, key) {
      const r = rows.get(key);
      const snap = r ? { version: String(r.version), value: JSON.parse(JSON.stringify(r.value)) as unknown } : null;
      await hooks.afterRead?.();
      return snap;
    },
    async update(_u, key, version, value) {
      const r = rows.get(key);
      if (!r || String(r.version) !== version) { stats.failedUpdates++; return false; }
      r.value = value; r.version = v++; stats.writes++;
      return true;
    },
    async create(_u, key, value) {
      if (rows.has(key)) { stats.failedCreates++; return false; }
      rows.set(key, { version: v++, value }); stats.writes++;
      return true;
    },
  };
  return { store, hooks, stats, value: (k: string) => rows.get(k)?.value };
}

function bothReadFirst(m: ReturnType<typeof memoryAppData>) {
  let waiting = 0;
  let release!: () => void;
  const both = new Promise<void>(r => { release = r; });
  m.hooks.afterRead = async () => {
    if (++waiting === 2) release();
    if (waiting <= 2) await both;
  };
}

const bp = (date: string, systolic: number) => ({ date, systolic, diastolic: 80 });

describe('saving an account item from two places', () => {
  it('phone and laptop each add a blood-pressure reading at the same moment: both are kept', async () => {
    const m = memoryAppData({ bp_log: [bp('2026-12-20', 120)] });
    bothReadFirst(m);
    const base = [bp('2026-12-20', 120)];
    const [a, b] = await Promise.all([
      saveAppData(m.store, 'u1', { key: 'bp_log', base, value: [...base, bp('2026-12-22', 131)] }, noPause),
      saveAppData(m.store, 'u1', { key: 'bp_log', base, value: [...base, bp('2026-12-22', 118)] }, noPause),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(m.stats.failedUpdates).toBe(1);
    const saved = m.value('bp_log') as Array<{ systolic: number }>;
    expect(saved.map(e => e.systolic).sort()).toEqual([118, 120, 131]);
  });

  it('a tab left open since yesterday keeps the readings saved elsewhere since', async () => {
    const m = memoryAppData({ bp_log: [bp('a', 1), bp('b', 2), bp('c', 3)] });
    const r = await saveAppData(m.store, 'u1', { key: 'bp_log', base: [bp('a', 1)], value: [bp('a', 1), bp('d', 4)] }, noPause);
    expect(r.ok && r.merged).toBe(true);
    expect(m.value('bp_log')).toEqual([bp('a', 1), bp('b', 2), bp('c', 3), bp('d', 4)]);
    // The answer is what is in her account now: the app keeps it as its copy.
    expect(r.ok && r.value).toEqual(m.value('bp_log'));
  });

  it('her delete still deletes', async () => {
    const m = memoryAppData({ bp_log: [bp('a', 1), bp('b', 2)] });
    await saveAppData(m.store, 'u1', { key: 'bp_log', base: [bp('a', 1), bp('b', 2)], value: [bp('b', 2)] }, noPause);
    expect(m.value('bp_log')).toEqual([bp('b', 2)]);
  });

  it('two first saves of an item: the one that loses the create merges into the winner', async () => {
    const m = memoryAppData({});
    bothReadFirst(m);
    const [a, b] = await Promise.all([
      saveAppData(m.store, 'u1', { key: 'pms_check', value: [{ date: 'x' }] }, noPause),
      saveAppData(m.store, 'u1', { key: 'pms_check', value: [{ date: 'y' }] }, noPause),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(m.stats.failedCreates).toBe(1);
    expect((m.value('pms_check') as Array<{ date: string }>).map(e => e.date).sort()).toEqual(['x', 'y']);
  });

  it('checklist ticks from two devices on different items both hold', async () => {
    const base = { checked: { passport: false, socks: false } };
    const m = memoryAppData({ hospital_bag: base });
    bothReadFirst(m);
    await Promise.all([
      saveAppData(m.store, 'u1', { key: 'hospital_bag', base, value: { checked: { passport: true, socks: false } } }, noPause),
      saveAppData(m.store, 'u1', { key: 'hospital_bag', base, value: { checked: { passport: false, socks: true } } }, noPause),
    ]);
    expect(m.value('hospital_bag')).toEqual({ checked: { passport: true, socks: true } });
  });

  it('an old row stored as a JSON string is read as its value', async () => {
    const m = memoryAppData({ bp_log: JSON.stringify([bp('a', 1)]) });
    await saveAppData(m.store, 'u1', { key: 'bp_log', base: [bp('a', 1)], value: [bp('a', 1), bp('b', 2)] }, noPause);
    expect(m.value('bp_log')).toEqual([bp('a', 1), bp('b', 2)]);
  });

  it('nothing new: nothing written', async () => {
    const m = memoryAppData({ bp_log: [bp('a', 1), bp('b', 2)] });
    const r = await saveAppData(m.store, 'u1', { key: 'bp_log', base: [bp('a', 1)], value: [bp('a', 1)] }, noPause);
    expect(r.ok && r.value).toEqual([bp('a', 1), bp('b', 2)]);
    expect(m.stats.writes).toBe(0);
  });

  it('gives up with a conflict after repeated collisions', async () => {
    const m = memoryAppData({ bp_log: [] });
    m.store.update = async () => false;
    expect(await saveAppData(m.store, 'u1', { key: 'bp_log', base: [], value: [bp('a', 1)] }, noPause)).toEqual({ ok: false, error: 'conflict' });
  });
});

describe('request validation', () => {
  it('needs a key and a value; base is optional', () => {
    expect(parseAppDataRequest({ key: 'bp_log', value: [] })).toEqual({ key: 'bp_log', value: [], base: undefined });
    expect(parseAppDataRequest({ key: 'bp_log', value: [1], base: [] })).toEqual({ key: 'bp_log', value: [1], base: [] });
    expect(parseAppDataRequest({ key: '', value: [] })).toBeNull();
    expect(parseAppDataRequest({ key: 'bp_log' })).toBeNull();
    expect(parseAppDataRequest({ key: 'bp_log', value: null })).toBeNull();
    expect(parseAppDataRequest({ key: 'x'.repeat(200), value: 1 })).toBeNull();
    expect(parseAppDataRequest({ key: 'bp_log', value: 'x'.repeat(600 * 1024) })).toBeNull();
  });
});

describe('SQL store', () => {
  it('scopes to the session user, checks the version, never replaces on create', async () => {
    const calls: Array<{ text: string; params: unknown[] }> = [];
    const sql = { query: async (text: string, params: unknown[]) => { calls.push({ text, params }); return [{ id: 'r1' }]; } };
    const s = neonAppDataStore(sql);
    await s.update('u1', 'bp_log', '7', [1]);
    expect(calls[0].text).toMatch(/WHERE user_id = \$1 AND key = \$2 AND xmin::text = \$3/);
    expect(calls[0].params).toEqual(['u1', 'bp_log', '7', '[1]']);
    await s.create('u1', 'bp_log', [1]);
    expect(calls[1].text).toMatch(/ON CONFLICT \(user_id, key\) DO NOTHING/);
  });
});
