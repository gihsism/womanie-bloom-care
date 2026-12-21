import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { straw10Stage } from '@/lib/straw10Stage';

// QA 2026-12-10: the Menopause and After-menopause pages said "Late
// reproductive (-3b): cycles are still regular" from one logged period.

const h = vi.hoisted(() => ({ rows: [] as Array<{ period_start_date: string; cycle_length: number }>, auth: { user: { id: 'u1' } } }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.rows, error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/useUserHealthContext', () => ({ useUserHealthContext: () => ({ loaded: true, menopausalFsh: false, labs: {} }) }));

import PerimenopauseStageCard from './PerimenopauseStageCard';

const NOW = new Date(); // the card stages against today
const day = (daysAgo: number) => {
  const d = new Date(NOW); d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const periods = (...daysAgo: number[]) => daysAgo.map(n => ({ period_start_date: day(n), cycle_length: 28 }));
const stage = (rows: Array<{ period_start_date: string }>, mode: string) => straw10Stage(rows, { menopausalFsh: false, mode, now: NOW }).stage;

describe('straw10Stage: "cycles are still regular" needs the evidence and the right page', () => {
  it('Menopause: one or two logged periods are too few to call cycles regular', () => {
    expect(stage(periods(7), 'menopause')).toBe('too-few');
    expect(stage(periods(35, 7), 'menopause')).toBe('too-few');
  });
  it('Menopause: from 3 regular periods on it says late reproductive', () => {
    expect(stage(periods(63, 35, 7), 'menopause')).toBe('-3b');
  });
  it('Menopause: 3 periods with a 60+ day gap or wide spread still stage as transition', () => {
    expect(stage(periods(100, 30, 2), 'menopause')).toBe('-1');
    expect(stage(periods(80, 60, 15, 2), 'menopause')).toBe('-2');
  });
  it('After menopause: never late reproductive, however regular the logs', () => {
    expect(stage(periods(7), 'post-menopause')).toBe('recent-bleed');
    expect(stage(periods(63, 35, 7), 'post-menopause')).toBe('recent-bleed');
    expect(stage(periods(91, 63, 35, 7), 'post-menopause')).toBe('recent-bleed');
  });
  it('After menopause: 12+ months without a period stages as postmenopause', () => {
    // 12 months (365 days) since last period → +1a (first year of postmenopause)
    expect(stage(periods(365), 'post-menopause')).toBe('+1a');
    // 13-24 months (400 days) since last period → +1b (the second year, STRAW+10)
    expect(stage(periods(400), 'post-menopause')).toBe('+1b');
    expect(stage([], 'post-menopause')).toBe('unknown');
  });
});

describe('PerimenopauseStageCard on the stage pages', () => {
  beforeEach(() => { h.rows = []; });
  const show = (mode: string) => render(<MemoryRouter><PerimenopauseStageCard mode={mode} /></MemoryRouter>);

  it('Menopause with one logged period: asks for 3, no "still regular", no Ask AI', async () => {
    h.rows = periods(7);
    show('menopause');
    expect(await screen.findByText(/Log at least 3 periods/)).toBeInTheDocument();
    expect(screen.queryByText(/still regular/i)).toBeNull();
    expect(screen.queryByText(/Late reproductive/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Ask AI/ })).toBeNull();
  });

  it('After menopause with a recent period: says it should be checked, never "still regular"', async () => {
    h.rows = periods(63, 35, 7);
    show('post-menopause');
    expect(await screen.findByText('Bleeding after menopause, even spotting or just once, should be checked by your doctor soon.')).toBeInTheDocument();
    expect(screen.getByText('Period in the last 12 months')).toBeInTheDocument();
    expect(screen.queryByText(/still regular|regular range/i)).toBeNull();
  });

  it('Menopause with 3 regular periods: shows late reproductive', async () => {
    h.rows = periods(63, 35, 7);
    show('menopause');
    expect(await screen.findByText('Late reproductive (-3b)')).toBeInTheDocument();
  });
});
