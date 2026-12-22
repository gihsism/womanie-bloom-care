import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { format, subDays } from 'date-fns';

// Medicines taken only on some cycle days (migration 030).

const h = vi.hoisted(() => ({
  meds: [] as Array<Record<string, unknown>>,
  periods: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  periodGate: null as Promise<void> | null,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      let inserting: Record<string, unknown> | null = null;
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'order', 'eq', 'limit', 'gte']) chain[k] = () => chain;
      chain.insert = (v: Record<string, unknown>) => { inserting = v; h.inserts.push(v); return chain; };
      let updating = false;
      chain.update = (v: Record<string, unknown>) => { updating = true; h.updates.push(v); return chain; };
      chain.then = (ok: (v: unknown) => unknown) => {
        if (updating) return Promise.resolve({ data: null, error: null }).then(ok);
        if (table === 'period_tracking' && h.periodGate) return h.periodGate.then(() => ({ data: h.periods, error: null })).then(ok);
        const data = inserting ? [{ id: 'new', active: true, ...inserting }] : table === 'period_tracking' ? h.periods : table === 'medications' ? h.meds : [];
        return Promise.resolve({ data, error: null }).then(ok);
      };
      return chain;
    },
  },
}));
const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useLifeEvents', () => ({
  useLifeEvents: () => ({ events: [], error: null, add: vi.fn(), remove: vi.fn() }),
  insertLifeEvent: vi.fn(async () => null),
}));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import MedicineLog from './MedicineLog';

const day = (n: number) => format(subDays(new Date(), n), 'yyyy-MM-dd');

beforeEach(() => {
  h.meds = [];
  h.periods = [];
  h.inserts = [];
  h.updates = [];
  h.periodGate = null;
});

// Review 2026-12-22: "second half" is recomputed from the cycle length. A
// form opened before the last period loaded (default 28 days -> day 15)
// must not move the stored start day when she only changes the dose.
describe('MedicineLog edit keeps the stored cycle days she did not touch', () => {
  it('a later-loaded cycle length does not rewrite "second half"', async () => {
    let open!: () => void;
    h.periodGate = new Promise<void>(r => { open = r; });
    h.meds = [{ id: 'm1', name: 'Progesterone', dose: '200 mg', times_per_day: 1, reminder_times: ['21:00'], stage: null, notes: null, active: true, cycle_day_from: 15, cycle_day_to: null }];
    h.periods = [{ period_start_date: day(3), cycle_length: 32 }];
    render(<MedicineLog stage="menstrual-cycle" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Progesterone' }));
    open();
    await waitFor(() => expect(screen.getByRole('option', { name: /Second half \(day 19/ })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '100 mg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0]).toMatchObject({ dose: '100 mg' });
    expect(h.updates[0]).not.toHaveProperty('cycle_day_from');
    expect(h.updates[0]).not.toHaveProperty('cycle_day_to');
  });
});

describe('MedicineLog cycle days', () => {
  it('saves "during my period" as cycle days 1 to 5', async () => {
    render(<MedicineLog stage="menstrual-cycle" />);
    fireEvent.click(await screen.findByRole('button', { name: /Add/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ibuprofen' } });
    fireEvent.change(screen.getByLabelText('Which days of my cycle'), { target: { value: 'period' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.inserts).toHaveLength(1));
    expect(h.inserts[0]).toMatchObject({ name: 'Ibuprofen', cycle_day_from: 1, cycle_day_to: 5 });
  });

  it('every day stays as before: no cycle columns are sent', async () => {
    render(<MedicineLog stage="menstrual-cycle" />);
    fireEvent.click(await screen.findByRole('button', { name: /Add/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Iron' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.inserts).toHaveLength(1));
    expect('cycle_day_from' in h.inserts[0]).toBe(false);
  });

  it('is not offered in pregnancy', async () => {
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: /Add/ }));
    expect(screen.queryByLabelText('Which days of my cycle')).not.toBeInTheDocument();
  });

  it('off its cycle days a medicine is never "Due" and says so', async () => {
    h.periods = [{ period_start_date: day(9), cycle_length: 28 }]; // today = cycle day 10
    h.meds = [{ id: 'm1', name: 'Ibuprofen', dose: null, times_per_day: 1, reminder_times: ['00:00'], stage: 'menstrual-cycle', notes: null, active: true, cycle_day_from: 1, cycle_day_to: 5 }];
    render(<MedicineLog stage="menstrual-cycle" />);
    expect(await screen.findByText(/Cycle days 1 to 5 \(today is day 10: not today\)/)).toBeInTheDocument();
    expect(screen.queryByText(/^Due /)).not.toBeInTheDocument();
  });

  it('on its days it is due as usual', async () => {
    h.periods = [{ period_start_date: day(1), cycle_length: 28 }]; // cycle day 2
    h.meds = [{ id: 'm1', name: 'Ibuprofen', dose: null, times_per_day: 1, reminder_times: ['00:00'], stage: 'menstrual-cycle', notes: null, active: true, cycle_day_from: 1, cycle_day_to: 5 }];
    render(<MedicineLog stage="menstrual-cycle" />);
    expect(await screen.findByText('Due 00:00')).toBeInTheDocument();
  });
});
