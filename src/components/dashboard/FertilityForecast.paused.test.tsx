import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { format, subDays } from 'date-fns';

// QA 2026-12-24: 28 days late, Home said "No period logged for 56 days"
// while "Next 3 cycles" on the stage page and My charts said "Period
// 24 Dec – 28 Dec, in 0 days". More than 14 days late: no forecast.

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

const tables: Record<string, unknown[]> = {};
function query(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'gte', 'order', 'limit']) q[m] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [] }).then(res);
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: (t: string) => query(t) } }));

const model = { loaded: true, periodRecords: [] as unknown[], prediction: { lutealLength: 14, predictedPeriodStart: new Date(), ovulationBasedStart: null } };
vi.mock('@/hooks/useCycleModel', () => ({ useCycleModel: () => model }));

import FertilityForecast from './FertilityForecast';

const d = (n: number) => format(subDays(new Date(), n), 'yyyy-MM-dd');

beforeEach(() => { for (const k of Object.keys(tables)) delete tables[k]; });

function setPeriods(lastDaysAgo: number) {
  const rows = [lastDaysAgo + 56, lastDaysAgo + 28, lastDaysAgo].map(n => ({ period_start_date: d(n), period_end_date: d(n - 4), cycle_length: 28 }));
  tables.period_tracking = rows;
  model.periodRecords = [...rows].reverse();
}

describe('FertilityForecast (Next 3 cycles)', () => {
  it('shows the forecast while the period is not late', async () => {
    setPeriods(10);
    model.prediction.predictedPeriodStart = subDays(new Date(), -18);
    render(<FertilityForecast lastPeriodStart={subDays(new Date(), 10)} />);
    expect(await screen.findByText('Next 3 cycles')).toBeInTheDocument();
  });

  it('shows nothing more than 14 days late (56 days since the last start)', async () => {
    setPeriods(56);
    model.prediction.predictedPeriodStart = new Date();
    const { container } = render(<FertilityForecast lastPeriodStart={subDays(new Date(), 56)} />);
    await new Promise(r => setTimeout(r, 10));
    expect(container.textContent).toBe('');
  });
});
