import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// QA 2026-12-10, offline on womanie.info: Home greeted "Good morning,
// there" with "Log your last period to start tracking" for a user with a
// period logged, and a failed profile read set every user's stage to
// period tracking (a pregnant user saw the period page).

const h = vi.hoisted(() => ({ offline: true, auth: { user: { id: 'u1' } } }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) chain[m] = () => chain;
      chain.maybeSingle = () => Promise.resolve(h.offline
        ? { data: null, error: new TypeError('Failed to fetch') }
        : table === 'period_tracking'
          ? { data: { period_start_date: '2026-12-03', cycle_length: 28 }, error: null }
          : { data: { full_name: 'Anna', life_stage: 'pregnancy', pregnancy_due_date: '2027-04-20' }, error: null });
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));

import { useStageProfile } from './useStageProfile';

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

beforeEach(() => { h.offline = true; });

describe('useStageProfile when her data cannot be loaded', () => {
  it('does not guess a stage and says the loads failed', async () => {
    const { result } = renderHook(() => useStageProfile(), { wrapper });
    await waitFor(() => expect(result.current.profileFailed).toBe(true));
    expect(result.current.selectedMode).toBeNull(); // was 'menstrual-cycle' for everyone
    expect(result.current.periodFailed).toBe(true);
  });

  it('loads by itself when the phone is back online', async () => {
    const { result } = renderHook(() => useStageProfile(), { wrapper });
    await waitFor(() => expect(result.current.profileFailed).toBe(true));
    h.offline = false;
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(result.current.selectedMode).toBe('pregnancy'));
    expect(result.current.profileFailed).toBe(false);
    expect(result.current.periodFailed).toBe(false);
    expect(result.current.periodData?.lastPeriodStart.getDate()).toBe(3);
  });

  it('Try again (retry) loads again', async () => {
    const { result } = renderHook(() => useStageProfile(), { wrapper });
    await waitFor(() => expect(result.current.profileFailed).toBe(true));
    h.offline = false;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.selectedMode).toBe('pregnancy'));
  });

  it('keeps the stage on screen when a later reload fails', async () => {
    h.offline = false;
    const { result } = renderHook(() => useStageProfile(), { wrapper });
    await waitFor(() => expect(result.current.selectedMode).toBe('pregnancy'));
    h.offline = true;
    act(() => result.current.retry());
    await new Promise(r => setTimeout(r, 20));
    expect(result.current.selectedMode).toBe('pregnancy');
    expect(result.current.profileFailed).toBe(false); // a stage is on screen
    expect(result.current.periodFailed).toBe(false); // so is her last period
  });
});
