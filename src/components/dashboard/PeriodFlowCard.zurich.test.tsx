// QA round 4 review (2026-12-24): the flow row stepped 24 hours at a time,
// so a period across the October clock change listed 25 Oct twice (and
// React warned about the duplicate key).
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  periods: [{ period_start_date: '2026-10-22', period_end_date: '2026-10-28' }],
  signals: [{ signal_date: '2026-10-22', notes: 'Flow: heavy' }, { signal_date: '2026-10-26', notes: 'Flow: light' }],
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'gte', 'order']) chain[k] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({ data: table === 'period_tracking' ? h.periods : h.signals, error: null }).then(ok);
      return chain;
    },
  },
}));

import PeriodFlowCard from './PeriodFlowCard';

describe('PeriodFlowCard across the 25 Oct 2026 clock change', () => {
  it('lists each day once: 22 to 28 Oct is 7 days, day 7 on the 28th', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 5, 12));
    const { container } = render(<PeriodFlowCard lastPeriodStart={new Date(2026, 9, 22)} />);
    await waitFor(() => expect(container.querySelector('[title^="Day 1 "]')).not.toBeNull());
    const titles = [...container.querySelectorAll('[title^="Day "]')].map(e => e.getAttribute('title')!);
    const dates = titles.map(t => /\((\d{4}-\d{2}-\d{2})\)/.exec(t)![1]);
    expect(dates).toEqual(['2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28']);
    expect(titles[6]).toMatch(/^Day 7 /);
    vi.useRealTimers();
  });
});
