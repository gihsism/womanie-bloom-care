import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { format, subDays } from 'date-fns';

// Home -> "Period 6 days late? Log it if it started" opens today's log.
// Ticking a flow and saving must log the period, not only a note.

const h = vi.hoisted(() => ({
  latest: null as null | Record<string, unknown>,
  inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  toasts: [] as Array<{ title: string; description?: string }>,
  emitted: 0,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      let op: 'select' | 'upsert' | 'insert' = 'select';
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.upsert = () => { op = 'upsert'; return chain; };
      chain.insert = (r: Record<string, unknown>) => { op = 'insert'; h.inserts.push({ table, row: r }); return chain; };
      const result = () => {
        if (op !== 'select') return { data: null, error: null };
        if (table === 'period_tracking') return { data: h.latest, error: null };
        return { data: null, error: null };
      };
      chain.maybeSingle = () => Promise.resolve(result());
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: (t: { title: string }) => h.toasts.push(t) }) }));
vi.mock('@/lib/data-events', () => ({ emitHealthDataChange: () => { h.emitted++; } }));

import DailyLogging from './DailyLogging';
import { installDayLogFetch } from '@/test/dayLogFetch';

// Today's log is saved through POST /api/me/day-log (a merge); it succeeds here.
installDayLogFetch(() => {});

const today = format(new Date(), 'yyyy-MM-dd');

function logFlow(mode: 'menstrual-cycle' | 'contraception', flow: string) {
  render(<DailyLogging selectedMode={mode} />);
  const group = screen.getByRole('group', { name: 'Period flow' });
  fireEvent.click(within(group).getByRole('button', { name: flow }));
  fireEvent.click(screen.getByRole('button', { name: /Save today's log/ }));
}

beforeEach(() => {
  localStorage.clear();
  h.latest = null;
  h.inserts = [];
  h.toasts = [];
  h.emitted = 0;
});

describe("today's log: period flow", () => {
  it('a medium flow when the period is late logs a period starting today', async () => {
    h.latest = { period_start_date: format(subDays(new Date(), 34), 'yyyy-MM-dd'), period_end_date: null, cycle_length: 28 };
    logFlow('menstrual-cycle', 'Medium');
    await waitFor(() => expect(h.inserts).toHaveLength(1));
    expect(h.inserts[0]).toEqual({
      table: 'period_tracking',
      row: { user_id: 'u1', period_start_date: today, period_end_date: null, cycle_length: 28 },
    });
    await waitFor(() => expect(h.toasts).toHaveLength(1));
    expect(h.toasts[0].description).toMatch(/period start/i);
    expect(h.emitted).toBe(1);
  });

  it('day 3 of the same period does not log a second one', async () => {
    h.latest = { period_start_date: format(subDays(new Date(), 2), 'yyyy-MM-dd'), period_end_date: null, cycle_length: 28 };
    logFlow('menstrual-cycle', 'Heavy');
    await waitFor(() => expect(h.toasts).toHaveLength(1));
    expect(h.inserts).toHaveLength(0);
    expect(h.toasts[0].description).toBe('Today is logged.');
  });

  it('spotting, or a bleed on contraception, is saved as a note only', async () => {
    logFlow('menstrual-cycle', 'Spotting');
    await waitFor(() => expect(h.toasts).toHaveLength(1));
    cleanup();
    logFlow('contraception', 'Medium');
    await waitFor(() => expect(h.toasts).toHaveLength(2));
    expect(h.inserts).toHaveLength(0);
  });

  it('screen readers hear which flow is selected', () => {
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    const group = screen.getByRole('group', { name: 'Period flow' });
    const light = within(group).getByRole('button', { name: 'Light' });
    expect(light).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(light);
    expect(light).toHaveAttribute('aria-pressed', 'true');
  });
});
