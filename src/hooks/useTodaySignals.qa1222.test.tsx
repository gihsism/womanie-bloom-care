import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// QA 2026-12-22, Home "Today" rows: what the hook hands the list when a
// read fails, before the reads answer, after midnight and on a stage
// switch. The database client never throws: a failed read is
// { data: null, error }, and that used to read as "nothing there".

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
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'gte', 'order', 'limit', 'maybeSingle', 'lte', 'in']) b[m] = () => b;
    b.eq = (col: string, v: unknown) => { if (col === 'kind') kind = String(v); return b; };
    b.then = (ok: (r: Res) => unknown, bad?: (e: unknown) => unknown) => {
      const key = kind ? `${table}:${kind}` : table;
      state.hits[key] = (state.hits[key] ?? 0) + 1;
      const r = state.tables[key] ?? { data: [], error: null };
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

describe('a failed refresh keeps what Home already showed', () => {
  it('an urgent lab result stays when the results read fails on a refresh', async () => {
    state.tables.current_extracted_data = { data: [{ id: '1', title: 'Potassium', status: 'critical', data_type: 'lab_result', date_recorded: '2026-12-20' }], error: null };
    const { result } = hook('menopause');
    await waitFor(() => expect(result.current.urgentResults).toEqual(['Potassium']));
    state.tables.current_extracted_data = FAIL;
    act(() => emitHealthDataChange());
    await readsOf('current_extracted_data', 2);
    expect(result.current.urgentResults).toEqual(['Potassium']);
  });

  it("today's visit stays when the visits read fails on a refresh", async () => {
    // Pinned so the Swiss day of "now" and of the visit agree in any machine time zone.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
    ok('/api/me/appointments', { appointments: [{ id: 'a1', scheduled_at: '2026-12-23T20:00:00Z', status: 'scheduled', duration: 5 }] });
    const { result } = hook('menopause');
    await waitFor(() => expect(result.current.appointmentToday).not.toBeNull());
    state.fetch['/api/me/appointments'] = { ok: false };
    act(() => emitHealthDataChange());
    await readsOf('/api/me/appointments', 2);
    expect(result.current.appointmentToday).not.toBeNull();
  });

  it('IVF: a 144 sign logged in the two-week wait stays when its read fails on a refresh', async () => {
    state.tables['life_events:tww_symptom'] = { data: [{ occurred_at: new Date(Date.now() - 3_600_000).toISOString(), data: { symptoms: ['Chest pain'] } }], error: null };
    const { result } = hook('ivf');
    await waitFor(() => expect(result.current.ivfWarningKind).toBe('emergency'));
    state.tables['life_events:tww_symptom'] = FAIL;
    act(() => emitHealthDataChange());
    await readsOf('life_events:tww_symptom', 2);
    expect(result.current.ivfWarningKind).toBe('emergency');
    expect(rankedTodayItems('ivf', result.current)[0].id).toBe('ivf-warning');
  });

  it("trying to conceive: today's temperature row stays when the log read fails on a refresh", async () => {
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
    state.tables.daily_health_signals = { data: [1, 2, 3].map(n => ({ signal_date: day(n), notes: 'BBT: 36.5 C', mood: null, discharge: null })), error: null };
    const { result } = hook('conception');
    await waitFor(() => expect(result.current.ttc?.bbtDue).toBe(true));
    state.tables.daily_health_signals = FAIL;
    act(() => emitHealthDataChange());
    await readsOf('daily_health_signals', 4); // setup check twice, the log twice
    expect(result.current.ttc?.bbtDue).toBe(true);
  });
});

describe('a failed read never invents a row', () => {
  it("medicines: today's ticks not loaded -> no 'due' row for a dose she took", async () => {
    state.tables.medications = { data: [{ id: 'm1', name: 'Iron', reminder_times: ['00:00'] }], error: null };
    state.tables['life_events:med_dose'] = FAIL;
    const { result } = hook('menopause');
    await readsOf('life_events:med_dose', 1);
    expect(result.current.medicinesDue ?? []).toEqual([]);
  });

  it("contraception: pill ticks not loaded -> no \"Today's pill not ticked yet\" (the card shows '—')", async () => {
    localStorage.setItem('contraception:u1:method', JSON.stringify('pill'));
    localStorage.setItem('contraception:u1:reminderTime', JSON.stringify('00:00'));
    state.tables.daily_health_signals = FAIL;
    const { result } = hook('contraception');
    await readsOf('daily_health_signals', 3); // setup check, mood log, pill ticks
    expect(result.current.pill ?? null).toBeNull();
    expect(rankedTodayItems('contraception', result.current).map(r => r.id)).not.toContain('pill-missed');
  });

  it('after the birth: vaccination records not loaded -> no "check the vaccine booklet" row', async () => {
    const birth = new Date(); birth.setMonth(birth.getMonth() - 2);
    state.tables.babies = { data: [{ id: 'b1', name: 'Mia', birth_date: ymd(birth) }], error: null };
    state.tables['life_events:baby_vaccine'] = FAIL;
    const { result } = hook('postpartum');
    await readsOf('life_events:baby_vaccine', 1);
    expect(result.current.babyVaccines ?? []).toEqual([]);
  });
});

/** A read that answers only when released; `calls` counts the reads started. */
function deferred() {
  const waiting: Array<(r: Res) => void> = [];
  return {
    fn: () => new Promise<Res>(r => { waiting.push(r); }),
    calls: () => waiting.length,
    release: (r: Res) => { while (waiting.length) waiting.shift()!(r); },
  };
}

describe('load state for the Today list', () => {
  it("'loading' until the reads answer, then 'ready'", async () => {
    const labs = deferred();
    state.tables.current_extracted_data = labs.fn;
    const { result } = hook('menopause');
    await waitFor(() => expect(labs.calls()).toBe(1));
    expect(result.current.loadState).toBe('loading');
    await act(async () => { labs.release({ data: [], error: null }); });
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
  });

  it("a stage switch is 'loading' again until the new stage's reads answer", async () => {
    const babies = deferred();
    const { result, rerender } = hook('menopause');
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
    state.tables.babies = babies.fn;
    rerender({ m: 'postpartum' });
    await waitFor(() => expect(babies.calls()).toBe(1));
    expect(result.current.loadState).toBe('loading');
    await act(async () => { babies.release({ data: [], error: null }); });
    await waitFor(() => expect(result.current.loadState).toBe('ready'));
  });
});

describe('stage switch and the clock', () => {
  it("a read started for the previous stage does not overwrite the new stage's rows", async () => {
    const old = deferred();
    state.tables.daily_health_signals = old.fn;
    const birth = new Date(); birth.setMonth(birth.getMonth() - 2);
    state.tables.babies = { data: [{ id: 'b1', name: 'Mia', birth_date: ymd(birth) }], error: null };
    const { result, rerender } = hook('menstrual-cycle');
    await waitFor(() => expect(old.calls()).toBe(2)); // setup check + the mood log read
    rerender({ m: 'postpartum' });
    await waitFor(() => expect(result.current.babyVaccines).toEqual([{ name: 'Mia', age: '2 months' }]));
    await act(async () => { old.release({ data: [], error: null }); });
    expect(result.current.babyVaccines).toEqual([{ name: 'Mia', age: '2 months' }]);
  });

  it("after the birth: yesterday's red flag drops off at midnight while Home stays open", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });
    const evening = new Date(2026, 11, 22, 23, 59, 30);
    vi.setSystemTime(evening);
    localStorage.setItem('postpartum:u1:recovery-checkins', JSON.stringify([{ week: 2, date: '2026-12-21', answers: {}, redFlags: ['heavy-bleeding'] }]));
    const { result } = hook('postpartum');
    await readsOf('babies', 1);
    expect(result.current.recoveryRedFlags).toEqual(['heavy-bleeding']);
    act(() => { vi.setSystemTime(new Date(2026, 11, 23, 0, 0, 40)); vi.advanceTimersByTime(60_000); });
    expect(result.current.recoveryRedFlags).toEqual([]);
  });
});
