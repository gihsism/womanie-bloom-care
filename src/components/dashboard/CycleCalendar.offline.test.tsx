import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10, offline: the period page said "Start tracking your cycle.
// Tap any day on the calendar below to mark the first day of your period"
// to a user with a period logged.

const h = vi.hoisted(() => ({ offline: true, auth: { user: { id: 'u1' } } }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(h.offline ? { data: null, error: new TypeError('Failed to fetch') } : { data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/hooks/useUserHealthContext', () => ({ useUserHealthContext: () => ({ loaded: true, labs: {} }) }));

import CycleCalendar from './CycleCalendar';

beforeEach(() => { h.offline = true; });

describe('CycleCalendar when her periods cannot be loaded', () => {
  it('says so, not "Start tracking your cycle"; Try again loads again', async () => {
    render(<MemoryRouter><CycleCalendar /></MemoryRouter>);
    expect(await screen.findByText("We couldn't load your periods just now. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.queryByText('Start tracking your cycle')).toBeNull();
    h.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Start tracking your cycle')).toBeInTheDocument(); // a real empty account
    expect(screen.queryByText(/couldn't load your periods/)).toBeNull();
  });
});

describe('CycleCalendar while loading', () => {
  it('reserves the screen in the cycle stages, so the cards below do not jump (layout shift, QA 2026-12-24)', () => {
    h.offline = false;
    const { unmount } = render(<MemoryRouter><CycleCalendar selectedMode="menstrual-cycle" /></MemoryRouter>);
    expect(screen.getByTestId('cycle-calendar-loading').className).toMatch(/min-h-\[calc\(100svh-6rem\)\]/);
    unmount();
    // Pregnancy shows a short calendar: no reserved screen there.
    render(<MemoryRouter><CycleCalendar selectedMode="pregnancy" pregnancyDueDate={new Date(2027, 4, 1)} /></MemoryRouter>);
    expect(screen.getByTestId('cycle-calendar-loading').className).not.toMatch(/min-h-/);
  });
});
