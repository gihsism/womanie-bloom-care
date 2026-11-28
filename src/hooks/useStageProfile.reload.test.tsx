import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Home's Today row "Period N days late?" and the period-late card read the
// last period from this hook. It loaded once, so a period logged from
// Home's Log sheet left both on screen until she left Home and came back.

const h = vi.hoisted(() => ({ start: '2026-10-01', auth: { user: { id: 'u1' } } }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.maybeSingle = () => Promise.resolve(table === 'period_tracking'
        ? { data: { period_start_date: h.start, cycle_length: 28 }, error: null }
        : { data: { full_name: 'Anna', life_stage: 'menstrual-cycle' }, error: null });
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));

import { useStageProfile } from './useStageProfile';
import { emitHealthDataChange } from '@/lib/data-events';

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

describe('useStageProfile period data', () => {
  it('reloads the last period when a period is logged elsewhere on the page', async () => {
    const { result } = renderHook(() => useStageProfile(), { wrapper });
    await waitFor(() => expect(result.current.periodData?.lastPeriodStart.getDate()).toBe(1));
    h.start = '2026-11-28';
    act(() => emitHealthDataChange());
    await waitFor(() => expect(result.current.periodData?.lastPeriodStart.getDate()).toBe(28));
    expect(result.current.periodData?.lastPeriodStart.getMonth()).toBe(10);
  });
});
