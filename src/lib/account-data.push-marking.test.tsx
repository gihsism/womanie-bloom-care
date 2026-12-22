import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Browser side of review F5 (QA 2026-12-22 lost updates): pushAccountData
// marks an edit unsynced the moment it is written: '2' while this page
// load's sync has not worked (offline start / sync still running), '1'
// once it has, and a '1' is never downgraded to '2'.
const state = { readOk: false };
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => ({
      select: async () => (state.readOk ? { data: [], error: null } : { data: null, error: { message: 'offline' } }),
      insert: async () => ({ error: null }),
    }),
  },
}));

const UID = 'u_push';
const KEY = `womanie_bp_log_${UID}`;
const FLAG = `${KEY}__unsynced`;

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  state.readOk = false;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ value: [{ systolic: 120 }] }), { status: 200 })));
});

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('pushAccountData marks her edit unsynced (F5)', () => {
  it("offline session: the edit is marked '2' at once and stays marked after the failed sync", async () => {
    const { pushAccountData } = await import('./account-data');
    window.localStorage.setItem(KEY, JSON.stringify([{ systolic: 120 }]));
    pushAccountData(UID, KEY);
    expect(window.localStorage.getItem(FLAG)).toBe('2');
    await vi.runAllTimersAsync();
    expect(window.localStorage.getItem(FLAG)).toBe('2');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("an existing '1' is not downgraded to '2' by a later edit before sync", async () => {
    const { pushAccountData } = await import('./account-data');
    window.localStorage.setItem(KEY, '[]');
    window.localStorage.setItem(FLAG, '1');
    pushAccountData(UID, KEY);
    expect(window.localStorage.getItem(FLAG)).toBe('1');
  });

  it("after this page load's sync worked: marked '1', then cleared once the save landed", async () => {
    state.readOk = true;
    const { pushAccountData, syncAccountData } = await import('./account-data');
    await syncAccountData(UID);
    window.localStorage.setItem(KEY, JSON.stringify([{ systolic: 120 }]));
    pushAccountData(UID, KEY);
    expect(window.localStorage.getItem(FLAG)).toBe('1');
    await vi.runAllTimersAsync();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(FLAG)).toBe('');
  });

  it('a key that is not account data is never marked', async () => {
    const { pushAccountData } = await import('./account-data');
    pushAccountData(UID, `not_listed_${UID}`);
    expect(window.localStorage.getItem(`not_listed_${UID}__unsynced`)).toBeNull();
  });
});
