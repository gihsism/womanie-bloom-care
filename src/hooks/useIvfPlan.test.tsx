import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// QA 2026-12-22 lost updates, item 4: the IVF plan is saved as a merge
// (POST /api/me/plan) against the plan this tab last saw, never upserted.
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const stored = vi.hoisted(() => ({ plan: null as unknown }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored.plan ? { plan: stored.plan } : null, error: null }) }) }),
      upsert: () => { throw new Error('the IVF plan is saved through POST /api/me/plan, never a whole-plan upsert'); },
    }),
  },
}));

import { useIvfPlan } from './useIvfPlan';
import { EMPTY_IVF_PLAN } from '@/lib/ivfJourney';

const T1 = '2026-12-20T20:30:00.000Z';
const T2 = '2026-12-21T21:00:00.000Z';
const loaded = { ...EMPTY_IVF_PLAN, stimStart: '2026-12-10', triggerAt: T1, triggerTz: 'Europe/Zurich' };

let reply: (b: Record<string, unknown>) => { status: number; body: unknown };
const sent: Array<Record<string, unknown>> = [];

beforeEach(() => {
  localStorage.clear();
  sent.length = 0;
  stored.plan = loaded;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe('/api/me/plan');
    const b = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push(b);
    const r = reply(b);
    if (r.status === 200) stored.plan = (r.body as { plan: unknown }).plan; // what the account now holds
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
});

describe('useIvfPlan save', () => {
  it('a stale tab saving a date sends what it loaded as the base, and then shows the newer trigger time', async () => {
    // Another device moved the trigger to T2; the server keeps it (the merge).
    reply = b => ({ status: 200, body: { plan: { ...(b.value as object), triggerAt: T2 }, merged: true, created: false, triggerKept: false } });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let state: string | undefined;
    await act(async () => { state = await result.current.save({ ...result.current.plan, transfer: '2026-12-27' }); });
    expect(state).toBe('saved');
    expect(sent[0]).toMatchObject({ table: 'ivf_plans', base: loaded, value: { transfer: '2026-12-27', triggerAt: T1 } });
    expect(sent[0]).not.toHaveProperty('user_id');
    expect(result.current.plan.triggerAt).toBe(T2);
    expect(JSON.parse(localStorage.getItem('womanie_ivf_plan_u1')!).triggerAt).toBe(T2);
  });

  it('a stale trigger time is refused: the stored one is shown and the save says "conflict"', async () => {
    reply = () => ({ status: 200, body: { plan: { ...loaded, triggerAt: T2 }, merged: true, created: false, triggerKept: true } });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let state: string | undefined;
    await act(async () => { state = await result.current.save({ ...result.current.plan, triggerAt: '2026-12-21T23:00:00.000Z' }); });
    expect(state).toBe('conflict');
    expect(result.current.plan.triggerAt).toBe(T2);
  });

  it('the next save uses the merged plan as its base', async () => {
    reply = b => ({ status: 200, body: { plan: { ...(b.value as object), triggerAt: T2 }, merged: true, created: false, triggerKept: false } });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.save({ ...result.current.plan, transfer: '2026-12-27' }); });
    await act(async () => { await result.current.save({ ...result.current.plan, testDate: '2027-01-05' }); });
    expect((sent.at(-1)!.base as { triggerAt: string }).triggerAt).toBe(T2);
  });

  it('no answer from the account keeps the plan on this device', async () => {
    reply = () => ({ status: 500, body: { error: 'x' } });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let state: string | undefined;
    await act(async () => { state = await result.current.save({ ...result.current.plan, transfer: '2026-12-27' }); });
    expect(state).toBe('device');
    expect(result.current.plan.transfer).toBe('2026-12-27');
    expect(JSON.parse(localStorage.getItem('womanie_ivf_plan_u1')!).transfer).toBe('2026-12-27');
  });

  // Review 2026-12-22: two quick saves from one tab (20:00, then 21:00).
  it('a second quick save waits for the first and is sent against what the first left in the account', async () => {
    const at20 = '2026-12-21T19:00:00.000Z', at21 = '2026-12-21T20:00:00.000Z';
    let releaseFirst!: () => void;
    const gate = new Promise<void>(r => { releaseFirst = r; });
    reply = b => ({ status: 200, body: { plan: b.value, merged: false, created: false, triggerKept: false } });
    const f = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const real = f.getMockImplementation()!;
    f.mockImplementationOnce(async (u: string, i?: RequestInit) => { await gate; return real(u, i); });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let first!: Promise<string>, second!: Promise<string>;
    act(() => { first = result.current.save({ ...result.current.plan, triggerAt: at20 }); });
    act(() => { second = result.current.save({ ...result.current.plan, triggerAt: at21 }); });
    await act(async () => { await Promise.resolve(); });
    expect(sent).toHaveLength(0); // the first is still in flight; the second has not left
    await act(async () => { releaseFirst(); await first; await second; });
    expect(sent).toHaveLength(2);
    expect((sent[1].base as { triggerAt: string }).triggerAt).toBe(at20);
    expect((sent[1].value as { triggerAt: string }).triggerAt).toBe(at21);
    expect(await second).toBe('saved');
    expect(result.current.plan.triggerAt).toBe(at21);
  });

  it('the trigger card sends the time she cleared', async () => {
    reply = b => ({ status: 200, body: { plan: b.value, merged: false, created: false, triggerKept: false } });
    const { result } = renderHook(() => useIvfPlan());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => { await result.current.save({ ...result.current.plan, triggerAt: null, triggerTz: null }, { clearedTriggerAt: T1 }); });
    expect(sent[0]).toMatchObject({ clearedTriggerAt: T1, value: { triggerAt: null } });
  });
});
