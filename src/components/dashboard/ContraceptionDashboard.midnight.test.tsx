import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// QA 2026-12-24: the pill page worked out "today" once per render. Left open
// past midnight (a 23:30 pill time is common), it kept showing yesterday as
// today ("All done for today!") and "Mark as Taken" ticked YESTERDAY's pill.

const h = vi.hoisted(() => ({ days: [] as string[] }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'gte', 'order']) chain[k] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/lib/dayNotes', () => ({
  updateDayNotes: vi.fn(async (_u: string, day: string) => { h.days.push(day); return null; }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/account-data', () => ({
  pushAccountData: vi.fn(),
  useAccountDataVersion: () => 0,
  useAccountDataLoadFailed: () => ({ failed: false, retry: vi.fn() }),
}));
vi.mock('./MethodComparisonCard', () => ({ default: () => null }));

import ContraceptionDashboard from './ContraceptionDashboard';

beforeEach(() => {
  h.days = [];
  localStorage.clear();
  localStorage.setItem('contraception:u1:method', JSON.stringify('pill'));
  localStorage.setItem('contraception:u1:pillType', JSON.stringify('combined-21-7'));
});
afterEach(() => { vi.useRealTimers(); });

describe('ContraceptionDashboard across midnight', () => {
  it('a tick after midnight goes to the new day', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 11, 24, 23, 58));
    render(<ContraceptionDashboard />);
    await screen.findByRole('button', { name: 'Mark as Taken' });
    await act(async () => { vi.setSystemTime(new Date(2026, 11, 25, 0, 2)); vi.advanceTimersByTime(61_000); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark as Taken' })); });
    expect(h.days).toEqual(['2026-12-25']);
  });

  it('pack day moves on at midnight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 11, 24, 23, 58));
    localStorage.setItem('contraception:u1:packStartDate', JSON.stringify('2026-12-20'));
    render(<ContraceptionDashboard />);
    expect(await screen.findByText('5/28')).toBeTruthy();
    await act(async () => { vi.setSystemTime(new Date(2026, 11, 25, 0, 2)); vi.advanceTimersByTime(61_000); });
    expect(screen.getByText('6/28')).toBeTruthy();
  });

  // QA 2026-12-24: the first tick started the pack "today"; mid-pack there
  // was no way to say which pill she is on, and the missed-pill steps work
  // from the pack week.
  it('she can say which pill of the pack she takes today', async () => {
    Element.prototype.scrollIntoView ??= () => {};
    render(<ContraceptionDashboard />);
    const trigger = await screen.findByTestId('pack-day-select');
    expect(trigger).toHaveAccessibleName('Pill number in your pack today');
    trigger.focus();
    await act(async () => { fireEvent.keyDown(trigger, { key: 'Enter' }); });
    await act(async () => { fireEvent.click(await screen.findByRole('option', { name: 'Pill 10' })); });
    expect(await screen.findByText('10/28')).toBeTruthy();
    const d = new Date(); d.setDate(d.getDate() - 9);
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(JSON.parse(localStorage.getItem('contraception:u1:packStartDate')!)).toBe(ymd);
  });
});
