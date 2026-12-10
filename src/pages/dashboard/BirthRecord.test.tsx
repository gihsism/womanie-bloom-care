import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

type Op = { table: string; op: string; values?: Record<string, unknown>; filters: Array<[string, unknown]> };
const h = vi.hoisted(() => ({
  babies: [] as Array<Record<string, unknown>>,
  ops: [] as Op[],
  failBabyUpdate: false,
  growth: [] as Array<Record<string, unknown>>,
  failGrowthInsert: false,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let op = 'select';
      let values: Record<string, unknown> | undefined;
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.eq = (c: string, v: unknown) => { filters.push([c, v]); return chain; };
      chain.update = (v: Record<string, unknown>) => { op = 'update'; values = v; return chain; };
      chain.insert = (v: Record<string, unknown>) => { op = 'insert'; values = v; return chain; };
      chain.then = (ok: (v: unknown) => unknown) => {
        h.ops.push({ table, op, values, filters });
        if (op === 'update' && table === 'babies' && h.failBabyUpdate) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok);
        if (op === 'insert' && table === 'life_events' && h.failGrowthInsert) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok);
        if (op === 'select' && table === 'life_events') return Promise.resolve({ data: h.growth, error: null }).then(ok);
        if (op === 'insert') return Promise.resolve({ data: [{ id: `${table}-new`, ...values }], error: null }).then(ok);
        if (op === 'select' && table === 'babies') return Promise.resolve({ data: h.babies, error: null }).then(ok);
        return Promise.resolve({ data: [], error: null }).then(ok);
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLifeEvents', () => ({ useLifeEvents: () => ({ events: [], error: null, add: vi.fn(), remove: vi.fn(), loaded: true }) }));
vi.mock('@/components/dashboard/DocumentUpload', () => ({ default: () => null }));

import BirthRecord from './BirthRecord';

const renderIt = () => render(<MemoryRouter><BirthRecord /></MemoryRouter>);

beforeEach(() => { h.babies = []; h.ops = []; h.failBabyUpdate = false; h.growth = []; h.failGrowthInsert = false; });

describe('BirthRecord: the baby she already added', () => {
  it('links her existing baby (same birth date) instead of adding a second one', async () => {
    h.babies = [{ id: 'b1', name: 'Mia', sex: 'Girl', birth_date: '2026-11-30' }];
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    expect(h.ops.some(o => o.table === 'babies' && o.op === 'insert')).toBe(false);
    const rec = h.ops.find(o => o.table === 'birth_records' && o.op === 'insert');
    expect(rec?.values?.baby_id).toBe('b1');
    // Her baby's name now shows in the form.
    expect((screen.getByLabelText('Baby’s name') as HTMLInputElement).value).toBe('Mia');
  });

  it('a name typed here renames the linked baby but keeps what the tracker knows', async () => {
    h.babies = [{ id: 'b1', name: 'Baby', sex: 'Boy', birth_date: null }];
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby’s name'), { target: { value: 'Leo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    const upd = h.ops.find(o => o.table === 'babies' && o.op === 'update');
    expect(upd?.values?.name).toBe('Leo');
    expect(upd?.values && 'sex' in upd.values).toBe(false);
    expect(upd?.values && 'birth_date' in upd.values).toBe(false);
    expect(h.ops.some(o => o.table === 'babies' && o.op === 'insert')).toBe(false);
  });

  it('adds a new baby when her only baby is an older child', async () => {
    h.babies = [{ id: 'old', name: 'Anna', sex: 'Girl', birth_date: '2022-04-01' }];
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby’s name'), { target: { value: 'Leo' } });
    fireEvent.change(screen.getByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    expect(h.ops.some(o => o.table === 'babies' && o.op === 'update')).toBe(false);
    expect(h.ops.find(o => o.table === 'birth_records' && o.op === 'insert')?.values?.baby_id).toBe('babies-new');
  });

  it('a failed baby save shows "Could not save" instead of Saved', async () => {
    h.babies = [{ id: 'b1', name: 'Baby', sex: null, birth_date: null }];
    h.failBabyUpdate = true;
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby’s name'), { target: { value: 'Leo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText(/Could not save/);
    await waitFor(() => expect(screen.queryByText('Saved')).not.toBeInTheDocument());
    expect(h.ops.some(o => o.table === 'birth_records' && o.op !== 'select')).toBe(false);
  });
});

describe('BirthRecord: which baby is this?', () => {
  const two = () => [
    { id: 'a', name: 'Anna', sex: 'Girl', birth_date: '2022-04-01' },
    { id: 'b', name: 'Ben', sex: 'Boy', birth_date: '2024-06-10' },
  ];

  it('asks which baby when she has several and none has this birth date, and saves nothing until she chooses', async () => {
    h.babies = two();
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    expect(await screen.findByText('Which baby is this?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Anna/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ben/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A new baby' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText(/Choose which baby this is/);
    expect(h.ops.some(o => o.table === 'birth_records' && o.op !== 'select')).toBe(false);
    expect(h.ops.some(o => o.table === 'babies' && o.op !== 'select')).toBe(false);
  });

  it('links the baby she picks and keeps that baby\'s birth date', async () => {
    h.babies = two();
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.change(screen.getByLabelText('Baby’s name'), { target: { value: 'Benjamin' } });
    fireEvent.click(await screen.findByRole('button', { name: /Ben \(born/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    expect(h.ops.find(o => o.table === 'birth_records' && o.op === 'insert')?.values?.baby_id).toBe('b');
    const upd = h.ops.find(o => o.table === 'babies' && o.op === 'update');
    expect(upd?.values?.name).toBe('Benjamin');
    expect(upd?.values && 'birth_date' in upd.values).toBe(false);
    expect(h.ops.some(o => o.table === 'babies' && o.op === 'insert')).toBe(false);
    // Linked now: the question is gone.
    expect(screen.queryByText('Which baby is this?')).not.toBeInTheDocument();
  });

  it('"A new baby" adds a new baby', async () => {
    h.babies = two();
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.change(screen.getByLabelText('Baby’s name'), { target: { value: 'Leo' } });
    fireEvent.click(await screen.findByRole('button', { name: 'A new baby' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    const ins = h.ops.find(o => o.table === 'babies' && o.op === 'insert');
    expect(ins?.values?.name).toBe('Leo');
    expect(ins?.values?.birth_date).toBe('2026-11-30');
    expect(h.ops.find(o => o.table === 'birth_records' && o.op === 'insert')?.values?.baby_id).toBe('babies-new');
  });

  it('no question when one of her babies has this birth date', async () => {
    h.babies = [...two(), { id: 'c', name: 'Cleo', sex: 'Girl', birth_date: '2026-11-30' }];
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    expect(screen.queryByText('Which baby is this?')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    expect(h.ops.find(o => o.table === 'birth_records' && o.op === 'insert')?.values?.baby_id).toBe('c');
  });
});

describe('BirthRecord: birth weight and length start the growth chart', () => {
  const fill = async () => {
    fireEvent.change(await screen.findByLabelText('Baby’s name'), { target: { value: 'Mia' } });
    fireEvent.change(screen.getByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.change(screen.getByLabelText('Weight (g)'), { target: { value: '3400' } });
    fireEvent.change(screen.getByLabelText('Length (cm)'), { target: { value: '50,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
  };
  const growthInserts = () => h.ops.filter(o => o.table === 'life_events' && o.op === 'insert');

  it('adds the first growth point at the birth date', async () => {
    h.babies = [{ id: 'b1', name: 'Mia', sex: 'Girl', birth_date: '2026-11-30' }];
    renderIt();
    await fill();
    await waitFor(() => expect(growthInserts()).toHaveLength(1));
    const v = growthInserts()[0].values!;
    expect(v.kind).toBe('baby_growth');
    expect(v.baby_id).toBe('b1');
    expect(v.occurred_at).toBe(new Date('2026-11-30T12:00:00').toISOString());
    expect(JSON.parse(v.data as string)).toEqual({ weight_g: 3400, length_cm: 50.5, head_cm: null, source: 'birth_record' });
  });

  it('never duplicates or overwrites an entry she already has on the birth date', async () => {
    h.babies = [{ id: 'b1', name: 'Mia', sex: 'Girl', birth_date: '2026-11-30' }];
    h.growth = [{ occurred_at: new Date('2026-11-30T09:00:00').toISOString() }];
    renderIt();
    await fill();
    await waitFor(() => expect(h.ops.some(o => o.table === 'life_events' && o.op === 'select')).toBe(true));
    await new Promise(r => setTimeout(r, 30));
    expect(growthInserts()).toHaveLength(0);
    expect(h.ops.some(o => o.table === 'life_events' && o.op === 'update')).toBe(false);
  });

  it('nothing is added without a weight or length', async () => {
    h.babies = [{ id: 'b1', name: 'Mia', sex: 'Girl', birth_date: '2026-11-30' }];
    renderIt();
    fireEvent.change(await screen.findByLabelText('Baby born'), { target: { value: '2026-11-30T08:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save birth details' }));
    await screen.findByText('Saved');
    expect(h.ops.some(o => o.table === 'life_events')).toBe(false);
  });

  it('says so when the growth point could not be saved', async () => {
    h.babies = [{ id: 'b1', name: 'Mia', sex: 'Girl', birth_date: '2026-11-30' }];
    h.failGrowthInsert = true;
    renderIt();
    await fill();
    expect(await screen.findByText(/could not be added to the growth chart/)).toBeInTheDocument();
  });
});
