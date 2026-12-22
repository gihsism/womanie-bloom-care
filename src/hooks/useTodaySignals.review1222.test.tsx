import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Review fixes to the Today rows QA (2026-12-22): kept rows only for the
// day they were worked out for, the 14- and 30-day windows at render
// time, the pill read's exception path, no retries in the background.

type Res = { data: unknown; error: unknown };
const state = vi.hoisted(() => ({
  // table (+ ':' + kind for life_events) -> result, or a function for a deferred one
  tables: {} as Record<string, Res | (() => Promise<Res>)>,
  fetch: {} as Record<string, { ok: boolean; body?: unknown }>,
  hits: {} as Record<string, number>,
}));

const auth = vi.hoisted(() => ({ user: { id: 'u1' }, loading: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useNotificationPrefs', () => ({ useNotificationPrefs: () => ({ appointmentReminders: true, cycleReminders: true }) }));
vi.mock('@/lib/account-data', async (orig) => ({ ...(await orig<object>()), useAccountDataVersion: () => 0 }));
vi.mock('@/integrations/db/client', () => {
  const builder = (table: string) => {
    let kind = '';
    let cols = '';
    const b: Record<string, unknown> = {};
    for (const m of ['gte', 'order', 'limit', 'maybeSingle', 'lte', 'in']) b[m] = () => b;
    b.select = (c: string) => { cols = c; return b; };
    b.eq = (col: string, v: unknown) => { if (col === 'kind') kind = String(v); return b; };
    b.then = (ok: (r: Res) => unknown, bad?: (e: unknown) => unknown) => {
      const key = kind ? `${table}:${kind}` : table;
      state.hits[key] = (state.hits[key] ?? 0) + 1;
      const r = state.tables[`${key}|${cols}`] ?? state.tables[key] ?? { data: [], error: null };
      return Promise.resolve(typeof r === 'function' ? r() : r).then(ok, bad);
    };
    return b;
  };
  return { db: { from: builder } };
});

import { useTodaySignals } from './useTodaySignals';
import { emitHealthDataChange } from '@/lib/data-events';
import { rankedTodayItems } from '@/lib/todayItems';
import type { LifeStage } from '@/components/dashboard/DashboardHeader';

const FAIL: Res = { data: null, error: { message: 'offline' } };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Wait until `key` has been read `n` times, then let its answer land. */
async function readsOf(key: string, n: number) {
  await waitFor(() => expect(state.hits[key] ?? 0).toBeGreaterThanOrEqual(n));
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
}

function ok(url: string, body: unknown) { state.fetch[url] = { ok: true, body }; }

beforeEach(() => {
  state.tables = {};
  state.fetch = {};
  state.hits = {};
  ok('/api/me/appointments', { appointments: [] });
  ok('/api/me/doctor-notes', { notes: [] });
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    state.hits[url] = (state.hits[url] ?? 0) + 1;
    const f = state.fetch[url] ?? { ok: false };
    return { ok: f.ok, json: async () => f.body };
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const hook = (mode: LifeStage) =>
  renderHook(({ m }) => useTodaySignals(null, 'Anna', { mode: m }), { initialProps: { m: mode } });
const fake = () => vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('rows kept after a failed read last only for their day', () => {
  it("medicines: yesterday's \"due\" row is dropped after midnight when the read fails", async () => {
    fake(); vi.setSystemTime(new Date(2026, 11, 22, 23, 58));
    state.tables.medications = { data: [{ id: 'm1', name: 'Iron', reminder_times: ['00:00'] }], error: null };
    const { result } = hook('menopause');
    await waitFor(() => expect(result.current.medicinesDue).toEqual([{ name: 'Iron', time: '00:00' }]));
    state.tables['life_events:med_dose'] = FAIL;
    vi.setSystemTime(new Date(2026, 11, 23, 0, 1));
    tick(60_000);
    await readsOf('life_events:med_dose', 2);
    expect(result.current.medicinesDue).toEqual([]);
  });

  it("after the birth: yesterday's baby vaccine row is dropped after midnight when the read fails", async () => {
    fake(); vi.setSystemTime(new Date(2026, 11, 22, 23, 58));
    state.tables.babies = { data: [{ id: 'b1', name: 'Mia', birth_date: '2026-10-22' }], error: null };
    const { result } = hook('postpartum');
    await waitFor(() => expect(result.current.babyVaccines).toEqual([{ name: 'Mia', age: '2 months' }]));
    // (d) the birth date reaches the mood-check rule.
    expect(ymd(result.current.postpartumBirth!)).toBe('2026-10-22');
    state.tables.babies = FAIL;
    vi.setSystemTime(new Date(2026, 11, 23, 0, 1));
    tick(60_000);
    expect(result.current.babyVaccines).toEqual([]);
  });
});

describe('windows worked out at render time', () => {
  it('a doctor note drops off when it turns 14 days old while Home stays open', async () => {
    fake(); const t0 = new Date(2026, 11, 22, 10, 0); vi.setSystemTime(t0);
    ok('/api/me/doctor-notes', { notes: [{ created_at: new Date(t0.getTime() - 14 * 86_400_000 + 30_000).toISOString() }] });
    const { result } = hook('menopause');
    await waitFor(() => expect(result.current.newDoctorNotes).toBe(1));
    tick(60_000);
    expect(result.current.newDoctorNotes).toBe(0);
  });

  it('a critical result older than 30 days is no urgent row but still counted (decision b)', async () => {
    const old = new Date(); old.setDate(old.getDate() - 60);
    state.tables.current_extracted_data = { data: [{ id: '1', title: 'Potassium', status: 'critical', data_type: 'lab_result', date_recorded: ymd(old) }], error: null };
    const { result } = hook('menopause');
    await waitFor(() => expect(result.current.flaggedResults).toBe(1));
    expect(result.current.urgentResults).toEqual([]);
    const rows = rankedTodayItems('menopause', result.current).map(r => r.id);
    expect(rows[0]).toBe('flagged-results');
    expect(rows).not.toContain('urgent-result');
  });
});

describe('pill read and background retries', () => {
  it('the pill read throwing on a refresh clears the pill row, as a failed read', async () => {
    localStorage.setItem('contraception:u1:method', JSON.stringify('pill'));
    localStorage.setItem('contraception:u1:reminderTime', JSON.stringify('00:00'));
    const { result } = hook('contraception');
    await waitFor(() => expect(result.current.pill?.takenToday).toBe(false));
    state.tables['daily_health_signals|signal_date, notes'] = () => Promise.reject(new Error('network'));
    act(() => emitHealthDataChange());
    await readsOf('daily_health_signals', 5);
    expect(result.current.pill ?? null).toBeNull();
  });

  it('no retry while the app is in the background; one when it comes back', async () => {
    fake();
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    state.fetch['/api/me/appointments'] = { ok: false };
    hook('menopause');
    await readsOf('/api/me/appointments', 1);
    tick(5 * 60_000);
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(state.hits['/api/me/appointments']).toBe(1);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await readsOf('/api/me/appointments', 2);
    expect(state.hits['/api/me/appointments']).toBe(2);
    delete (document as unknown as Record<string, unknown>).hidden;
  });
});
