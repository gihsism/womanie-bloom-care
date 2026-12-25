import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { format, subDays } from 'date-fns';
import { axeViolations } from '@/test/axe';

// A11Y 2026-12-25, pill tracker: the 30-day log was coloured squares only
// (a hover title, never read on a phone); "Mark as Taken" went away under
// the finger and focus fell to the top of the page; emoji were read out
// ("fire", "flexed biceps"); the small buttons had 28 px targets.

const h = vi.hoisted(() => ({ rows: [] as Array<{ signal_date: string; notes: string | null }> }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'gte', 'order']) chain[k] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.rows, error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/lib/dayNotes', () => ({
  // Saves the day's note the way the page builds it, so the reload sees it.
  updateDayNotes: vi.fn(async (_u: string, day: string, f: (n: string | null) => string | null) => {
    h.rows = [...h.rows.filter(r => r.signal_date !== day), { signal_date: day, notes: f(null) }];
    return null;
  }),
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
import { updateDayNotes } from '@/lib/dayNotes';

const ymd = (d: Date) => format(d, 'yyyy-MM-dd');

beforeEach(() => {
  h.rows = [];
  localStorage.clear();
  localStorage.setItem('contraception:u1:method', JSON.stringify('pill'));
  localStorage.setItem('contraception:u1:pillType', JSON.stringify('combined-21-7'));
});

async function noteFor(status: 'on-time' | 'late' | 'missed'): Promise<string | null> {
  // The page's own note format for a day's pill (via the mocked save).
  let out: string | null = null;
  (updateDayNotes as unknown as { mockImplementationOnce: (f: unknown) => void }).mockImplementationOnce(
    async (_u: string, _d: string, f: (n: string | null) => string | null) => { out = f(null); return null; });
  const { unmount } = render(<ContraceptionDashboard />);
  const btn = await screen.findByRole('button', { name: status === 'on-time' ? 'Mark as Taken' : status === 'late' ? 'Took it late' : 'Missed today' });
  await userEvent.click(btn);
  unmount();
  return out;
}

describe('the 30-day pill log', () => {
  it('is a named list; each square says its day and status, not only its colour', async () => {
    const lateNote = await noteFor('late');
    const missedNote = await noteFor('missed');
    const today = new Date();
    h.rows = [
      { signal_date: ymd(subDays(today, 2)), notes: lateNote },
      { signal_date: ymd(subDays(today, 1)), notes: missedNote },
    ];
    render(<ContraceptionDashboard />);
    const list = await screen.findByRole('list', { name: 'Pill log, last 30 days' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(30);
    await waitFor(() => expect(items[27]).toHaveTextContent(`${format(subDays(today, 2), 'EEE d MMM')}: taken late`));
    expect(items[28]).toHaveTextContent(`${format(subDays(today, 1), 'EEE d MMM')}: missed`);
    expect(items[29]).toHaveTextContent(`${format(today, 'EEE d MMM')}, today: not logged`);
  });
});

describe('Mark as Taken with a keyboard and a screen reader', () => {
  it('after the tap, focus moves to "All done for today!" instead of the top of the page', async () => {
    const user = userEvent.setup();
    render(<ContraceptionDashboard />);
    await user.click(await screen.findByRole('button', { name: 'Mark as Taken' }));
    const done = await screen.findByText('All done for today!');
    await waitFor(() => expect(document.activeElement).toBe(done.parentElement));
  });

  it('emoji are not read out; the status badge reads as words', async () => {
    const user = userEvent.setup();
    render(<ContraceptionDashboard />);
    await user.click(await screen.findByRole('button', { name: 'Mark as Taken' }));
    await screen.findByText('All done for today!');
    for (const e of ['🔥', '💪', '✓']) {
      for (const el of screen.queryAllByText((_, n) => !!n && n.children.length === 0 && (n.textContent ?? '').includes(e))) {
        expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
      }
    }
    expect(screen.getByText('Taken on time')).toBeInTheDocument();
  });

  it('the small buttons get the 44 px touch area and the page passes axe', async () => {
    const { container } = render(<ContraceptionDashboard />);
    for (const name of ['Took it late', 'Missed today', 'Change Method', 'Pill type']) {
      expect(await screen.findByRole(name === 'Pill type' ? 'combobox' : 'button', { name })).toHaveClass('tap-target');
    }
    expect(await axeViolations(container)).toEqual([]);
  });
});
