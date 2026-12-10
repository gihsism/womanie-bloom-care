import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// The db client never throws: a failed save comes back as `error`. The
// pregnancy saves used to ignore it and show success anyway.

const h = vi.hoisted(() => ({
  failUpdate: false,
  toasts: [] as Array<{ title: string; variant?: string }>,
  auth: { user: { id: 'u1' } },
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      let updating = false;
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.update = () => { updating = true; return chain; };
      chain.maybeSingle = () => Promise.resolve(table === 'period_tracking'
        ? { data: null, error: null }
        : { data: { full_name: 'Anna', life_stage: 'pregnancy', pregnancy_due_date: '2027-03-01' }, error: null });
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(updating && h.failUpdate ? { data: null, error: { message: 'down' } } : { data: null, error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: (t: { title: string; variant?: string }) => { h.toasts.push(t); } }) }));

import { useStageProfile } from './useStageProfile';

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

async function loaded() {
  const r = renderHook(() => useStageProfile(), { wrapper });
  await waitFor(() => expect(r.result.current.pregnancyDueDate?.getMonth()).toBe(2));
  return r.result;
}

beforeEach(() => { h.failUpdate = false; h.toasts = []; });

describe('useStageProfile pregnancy saves', () => {
  it('a failed due-date save puts the old date back and says so', async () => {
    const result = await loaded();
    h.failUpdate = true;
    let ok: boolean | undefined;
    await act(async () => { ok = await result.current.setPregnancyDue(new Date(2027, 4, 10)); });
    expect(ok).toBe(false);
    expect(result.current.pregnancyDueDate?.getMonth()).toBe(2);
    expect(h.toasts).toEqual([expect.objectContaining({ title: 'Could not save your due date', variant: 'destructive' })]);
  });

  it('a saved due date stays', async () => {
    const result = await loaded();
    await act(async () => { await result.current.setPregnancyDue(new Date(2027, 4, 10)); });
    expect(result.current.pregnancyDueDate?.getMonth()).toBe(4);
    expect(h.toasts).toEqual([]);
  });

  it('a failed reset keeps her pregnancy and shows no "reset" success', async () => {
    const result = await loaded();
    h.failUpdate = true;
    await act(async () => { await result.current.resetPregnancy(); });
    expect(result.current.pregnancyDueDate).not.toBeNull();
    expect(h.toasts.map(t => t.title)).toEqual(['Could not reset pregnancy tracking']);
  });

  it('a successful reset clears it and confirms', async () => {
    const result = await loaded();
    await act(async () => { await result.current.resetPregnancy(); });
    expect(result.current.pregnancyDueDate).toBeNull();
    expect(h.toasts.map(t => t.title)).toEqual(['Pregnancy tracking reset']);
  });

  it('a failed switch to after birth stays in pregnancy and says so', async () => {
    const result = await loaded();
    h.failUpdate = true;
    await act(async () => { await result.current.switchToPostpartum(); });
    expect(result.current.selectedMode).toBe('pregnancy');
    expect(result.current.pregnancyDueDate).not.toBeNull();
    expect(h.toasts.map(t => t.title)).toEqual(['Could not switch mode']);
  });

  it('a successful switch moves to after birth', async () => {
    const result = await loaded();
    await act(async () => { await result.current.switchToPostpartum(); });
    expect(result.current.selectedMode).toBe('postpartum');
    expect(h.toasts.map(t => t.title)).toEqual(['Switched to after birth']);
  });
});
