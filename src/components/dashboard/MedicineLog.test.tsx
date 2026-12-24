import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ table: string; values: Record<string, unknown>; filters: Array<[string, unknown]> }>,
  inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
  lifeEvents: [] as Array<{ kind: string; data: unknown }>,
  // Before migration 027: a write naming the supply columns fails.
  failSupply: false,
  // The server's 426 for an out-of-date app (api/_lib/whole-row-retire.ts).
  failOutdated: false,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let pending: { kind: 'update'; values: Record<string, unknown> } | null = null;
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.order = () => chain;
      chain.eq = (c: string, v: unknown) => { filters.push([c, v]); return chain; };
      chain.update = (values: Record<string, unknown>) => { pending = { kind: 'update', values }; return chain; };
      chain.insert = (values: Record<string, unknown>) => { h.inserts.push({ table, values }); return chain; };
      chain.then = (ok: (v: unknown) => unknown) => {
        if (pending) h.updates.push({ table, values: pending.values, filters });
        const error = h.failOutdated && pending ? { error: 'out of date', code: 'client_outdated', reload: true } : h.failSupply && pending && ['pack_size', 'ends_on', 'pack_started_on'].some(k => k in pending!.values) ? { message: 'column "pack_size" does not exist' } : null;
        return Promise.resolve({ data: pending ? null : h.rows, error }).then(ok);
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLifeEvents', () => ({
  useLifeEvents: () => ({ events: [], error: null, add: vi.fn(), remove: vi.fn() }),
  insertLifeEvent: vi.fn(async (_u: string, kind: string, e: { data: unknown }) => { h.lifeEvents.push({ kind, data: e.data }); return null; }),
}));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import MedicineLog from './MedicineLog';

beforeEach(() => {
  h.rows = [];
  h.updates = [];
  h.inserts = [];
  h.lifeEvents = [];
  h.failSupply = false;
  h.failOutdated = false;
});

describe('MedicineLog add form', () => {
  // QA 2026-11-26: Cancel cleared the name and dose but kept the extra
  // reminder times, so the next "Add" opened with them still there.
  it('Cancel resets the reminder times to the single 08:00 default', async () => {
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: /Add/ }));
    fireEvent.click(screen.getByRole('button', { name: '+ time' }));
    expect(screen.getAllByLabelText(/Reminder time/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    const times = screen.getAllByLabelText(/Reminder time/) as HTMLInputElement[];
    expect(times.map(t => t.value)).toEqual(['08:00']);
  });
});

describe('MedicineLog edit', () => {
  const IRON = { id: 'med-1', name: 'Iron', dose: '100 mg', times_per_day: 1, reminder_times: ['08:00'], stage: 'pregnancy', notes: null, active: true };

  it('edits name, dose and reminder times in place (same row), and records the change in history', async () => {
    h.rows = [IRON];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    const nameBox = screen.getByLabelText('Name') as HTMLInputElement;
    expect(nameBox.value).toBe('Iron');
    expect((screen.getByLabelText('Dose (optional)') as HTMLInputElement).value).toBe('100 mg');
    fireEvent.change(nameBox, { target: { value: 'Iron bisglycinate' } });
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '50 mg' } });
    fireEvent.change(screen.getByLabelText('Reminder time 1'), { target: { value: '20:00' } });
    fireEvent.click(screen.getByRole('button', { name: '+ time' })); // adds 20:00 again: de-duplicated
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(h.updates).toHaveLength(1));
    const u = h.updates[0];
    expect(u.table).toBe('medications');
    expect(u.values).toMatchObject({ name: 'Iron bisglycinate', dose: '50 mg', reminder_times: ['20:00'] });
    expect(u.values).not.toHaveProperty('times_per_day'); // still 1: unchanged fields are not sent (QA 2026-12-22)
    expect(u.filters).toEqual([['id', 'med-1'], ['user_id', 'u1']]);
    expect(h.inserts.filter(i => i.table === 'medications')).toHaveLength(0); // never a new row
    expect(h.lifeEvents).toEqual([{
      kind: 'med_change',
      data: {
        medication_id: 'med-1',
        before: { name: 'Iron', dose: '100 mg', reminder_times: ['08:00'] },
        after: { name: 'Iron bisglycinate', dose: '50 mg', reminder_times: ['20:00'] },
      },
    }]);
    expect(await screen.findByText('Iron bisglycinate')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).toBeNull(); // form closed
  });

  // QA 2026-11-26 (round 4): the edit form showed "Started on" empty and
  // ignored it, so a wrong HRT start date could never be corrected and the
  // menopause trends / HRT questions kept the wrong date.
  it('edit shows the saved start date and saves a corrected one', async () => {
    h.rows = [{ ...IRON, started_on: '2026-11-06' }];
    render(<MedicineLog stage="menopause" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    const started = screen.getByLabelText('Started on (optional)') as HTMLInputElement;
    expect(started.value).toBe('2026-11-06');
    fireEvent.change(started, { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0].values).toMatchObject({ started_on: '2026-11-01' });
    expect(h.lifeEvents[0].data).toMatchObject({
      before: { started_on: '2026-11-06' }, after: { started_on: '2026-11-01' },
    });
  });

  it('edit without touching the start date does not rewrite it', async () => {
    h.rows = [{ ...IRON, started_on: '2026-11-06' }];
    render(<MedicineLog stage="menopause" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '50 mg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0].values).not.toHaveProperty('started_on');
  });

  // QA 2026-12-22 lost updates, item 5: the form sent every field, so a
  // device that only moved the reminder time put back the dose it had
  // opened with, over a dose changed on another device meanwhile.
  it('sends only the fields she changed, so a dose changed elsewhere is not put back', async () => {
    h.rows = [{ ...IRON, started_on: '2026-11-06', ends_on: '2026-12-31', pack_size: 30, pack_started_on: '2026-11-06', cycle_day_from: null, cycle_day_to: null }];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Reminder time 1'), { target: { value: '21:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(Object.keys(h.updates[0].values).sort()).toEqual(['reminder_times', 'updated_at']);
    expect(h.updates[0].values.reminder_times).toEqual(['21:00']);
    expect(h.updates[0].filters).toEqual([['id', 'med-1'], ['user_id', 'u1']]);
  });

  // Review 2026-12-22: a field she clears on purpose must still be sent.
  it('a dose, pack size or course end cleared on purpose is sent as empty', async () => {
    h.rows = [{ ...IRON, ends_on: '2026-12-31', pack_size: 30, pack_started_on: '2026-11-06', cycle_day_from: null, cycle_day_to: null }];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/^Doses in pack/), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/^Last day of the course/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    const v = h.updates[0].values;
    expect(v.dose).toBeNull();
    expect(v.pack_size).toBeNull();
    expect(v.ends_on).toBeNull();
    expect(v).not.toHaveProperty('name');
    expect(v).not.toHaveProperty('reminder_times');
  });

  it('a save refused as out of date asks her to reload instead of "Could not save"', async () => {
    h.rows = [IRON];
    h.failOutdated = true;
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '50 mg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('A newer version is ready — please reload')).toBeTruthy();
    expect(screen.queryByText(/Could not save/)).toBeNull();
  });

  it('saving the form unchanged writes nothing', async () => {
    h.rows = [IRON];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    expect(h.updates).toHaveLength(0);
    expect(h.lifeEvents).toHaveLength(0);
  });

  it('Cancel leaves the medicine unchanged', async () => {
    h.rows = [IRON];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Something else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(h.updates).toHaveLength(0);
    expect(screen.getByText('Iron')).toBeInTheDocument();
  });
});

describe('MedicineLog pack and course end (migration 027)', () => {
  const IRON = { id: 'med-1', name: 'Iron', dose: null, times_per_day: 1, reminder_times: ['08:00'], stage: null, notes: null, active: true };

  it('saves doses in pack with its start day, and shows how long it lasts', async () => {
    h.rows = [{ ...IRON, ends_on: null, pack_size: null, pack_started_on: null }];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Doses in pack (optional)'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Pack started on'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0].values).toMatchObject({ pack_size: 30, pack_started_on: '2026-11-01' });
    expect(h.updates[0].values).not.toHaveProperty('ends_on'); // unchanged: not sent (QA 2026-12-22)
    expect(await screen.findByText(/Pack lasts until/)).toBeInTheDocument();
  });

  it('a medicine saved before the migration is updated without the new fields', async () => {
    h.rows = [IRON];
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '50 mg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(1));
    expect(h.updates[0].values).not.toHaveProperty('pack_size');
    expect(h.updates[0].values).not.toHaveProperty('ends_on');
  });

  it('without the columns yet, keeps the rest of the edit and says the pack was not stored', async () => {
    h.rows = [IRON];
    h.failSupply = true;
    render(<MedicineLog stage="pregnancy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Iron' }));
    fireEvent.change(screen.getByLabelText('Dose (optional)'), { target: { value: '50 mg' } });
    fireEvent.change(screen.getByLabelText('Last day of the course (optional)'), { target: { value: '2026-12-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.updates).toHaveLength(2));
    expect(h.updates[1].values).toMatchObject({ dose: '50 mg' });
    expect(h.updates[1].values).not.toHaveProperty('ends_on');
    expect(await screen.findByText(/could not be stored yet/)).toBeInTheDocument();
  });
});

// QA round 4 (2026-12-24): after "Stop tracking", focus fell to the top of
// the page (its row and button are gone); a keyboard or screen-reader user
// lost her place on the Stage page.
describe('MedicineLog stop tracking', () => {
  it('focus moves to the "Medicines & supplements" heading', async () => {
    h.rows = [{ id: 'med-1', name: 'Iron', dose: '100 mg', times_per_day: 1, reminder_times: ['08:00'], stage: 'pregnancy', notes: null, active: true }];
    render(<MedicineLog stage="pregnancy" />);
    const stop = await screen.findByRole('button', { name: 'Stop tracking Iron' });
    stop.focus();
    fireEvent.click(stop);
    const yes = await screen.findByRole('button', { name: 'Stop tracking' });
    yes.focus();
    fireEvent.click(yes);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop tracking Iron' })).toBeNull());
    await waitFor(() => expect(screen.getByRole('heading', { name: /Medicines & supplements/ })).toHaveFocus());
  });
});
