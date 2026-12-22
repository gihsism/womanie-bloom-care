import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';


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
import { rankedTodayItems } from '@/lib/todayItems';
import type { LifeStage } from '@/components/dashboard/DashboardHeader';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Review of 95f1bf01: the birth date is "unknown" only once the birth read
// answered with none on file. Loading or a failed read changes no mood row.

const hook = () => renderHook(() => useTodaySignals(null, 'Anna', { mode: 'postpartum' as LifeStage }));
const moodRow = (s: Parameters<typeof rankedTodayItems>[1]) => rankedTodayItems('postpartum', s).find(r => r.id === 'mood-check');
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };

beforeEach(() => {
  state.tables = {};
  state.hits = {};
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ appointments: [], notes: [] }) })));
  // She took the check 3 days ago (her real EPDS).
  localStorage.setItem('womanie_epds_history_u1', JSON.stringify([{ date: daysAgo(3), total: 4, answers: [] }]));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('postpartum mood row and the birth read', () => {
  it('while the birth read is loading: no birth-date row (birth still undefined)', async () => {
    let release: (r: Res) => void = () => {};
    state.tables.birth_records = () => new Promise<Res>(r => { release = r; });
    const { result } = hook();
    await waitFor(() => expect(state.hits.birth_records ?? 0).toBeGreaterThan(0));
    expect(result.current.postpartumBirth).toBeUndefined();
    expect(result.current.postpartumWeeks).toBeUndefined();
    expect(moodRow(result.current)).toBeUndefined();
    await act(async () => { release({ data: [], error: null }); });
  });

  it('a failed birth read: still no birth-date row, her EPDS is not overridden', async () => {
    state.tables.birth_records = { data: null, error: { message: 'offline' } };
    const { result } = hook();
    await waitFor(() => expect(state.hits.birth_records ?? 0).toBeGreaterThan(0));
    await act(async () => { await new Promise(r => setTimeout(r, 30)); });
    expect(result.current.postpartumBirth).toBeUndefined();
    expect(moodRow(result.current)).toBeUndefined();
  });

  it('a failed read after a good one keeps the known birth date (no row change)', async () => {
    state.tables.birth_records = { data: [{ birth_at: `${daysAgo(60)}T12:00:00Z` }], error: null };
    const { result } = hook();
    await waitFor(() => expect(result.current.postpartumBirth).toBeInstanceOf(Date));
    expect(moodRow(result.current)).toBeUndefined(); // checked 3 days ago, after the birth
  });

  it('truly unknown (read answered, nothing on file): the prompt with the birth-date note', async () => {
    const { result } = hook();
    await waitFor(() => expect(result.current.postpartumBirth).toBeNull());
    expect(result.current.postpartumWeeks).toBeNull();
    expect(moodRow(result.current)?.note).toBe("Add your baby's birth date for better timing");
  });
});
