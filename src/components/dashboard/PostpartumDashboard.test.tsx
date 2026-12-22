import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { format, subDays } from 'date-fns';

// The db client never throws: a failed save comes back as `error`.

type Op = { table: string; op: string; values?: Record<string, unknown> };
const h = vi.hoisted(() => ({
  records: [] as Array<Record<string, unknown>>,
  babies: [] as Array<Record<string, unknown>>,
  ops: [] as Op[],
  failWrite: false,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      let op = 'select';
      let values: Record<string, unknown> | undefined;
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.eq = () => chain;
      chain.update = (v: Record<string, unknown>) => { op = 'update'; values = v; return chain; };
      chain.insert = (v: Record<string, unknown>) => { op = 'insert'; values = v; return chain; };
      chain.then = (ok: (v: unknown) => unknown) => {
        h.ops.push({ table, op, values });
        if (op !== 'select') return Promise.resolve(h.failWrite ? { data: null, error: { message: 'down' } } : { data: [{ id: 'r-new' }], error: null }).then(ok);
        return Promise.resolve({ data: table === 'babies' ? h.babies : h.records, error: null }).then(ok);
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('./BabyTracker', () => ({ default: () => null }));
vi.mock('./PostpartumLochiaCard', () => ({ default: () => null }));
vi.mock('./PostpartumPelvicFloor', () => ({ default: () => null }));
vi.mock('./PostpartumRecoveryCheckin', () => ({ default: () => null }));
vi.mock('./PostpartumNutrition', () => ({ default: () => null }));

import PostpartumDashboard from './PostpartumDashboard';
import { emitEpdsSaved } from '@/lib/epdsHistory';

const day = (n: number) => format(subDays(new Date(), n), 'yyyy-MM-dd');

beforeEach(() => {
  localStorage.clear();
  h.records = []; h.babies = []; h.ops = []; h.failWrite = false;
});

describe('PostpartumDashboard birth date saves', () => {
  it('a failed save says "Could not save" and keeps the form open with her date', async () => {
    h.failWrite = true;
    render(<PostpartumDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Set birth date' }));
    fireEvent.change(screen.getByLabelText("Baby's birth date"), { target: { value: day(10) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.getByText('When was your baby born?')).toBeInTheDocument();
    expect((screen.getByLabelText("Baby's birth date") as HTMLInputElement).value).toBe(day(10));
    expect(localStorage.getItem('womanie_postpartum_birth_u1')).toBeNull();
  });

  it('a saved date moves on to the recovery view', async () => {
    render(<PostpartumDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Set birth date' }));
    fireEvent.change(screen.getByLabelText("Baby's birth date"), { target: { value: day(5) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('5 days postpartum')).toBeInTheDocument();
    expect(h.ops.find(o => o.table === 'birth_records' && o.op === 'insert')).toBeTruthy();
    expect(localStorage.getItem('womanie_postpartum_birth_u1')).toBe(day(5));
  });

  it('the one-time copy of a device-only date tells her when it was not saved', async () => {
    localStorage.setItem('womanie_postpartum_birth_u1', day(20));
    h.failWrite = true;
    render(<PostpartumDashboard />);
    expect(await screen.findByText(/only on this device for now/)).toBeInTheDocument();
    expect(screen.getByText('2 weeks postpartum')).toBeInTheDocument();
  });

  it('a successful one-time copy shows no warning', async () => {
    localStorage.setItem('womanie_postpartum_birth_u1', day(20));
    render(<PostpartumDashboard />);
    await waitFor(() => expect(h.ops.some(o => o.op === 'insert')).toBe(true));
    expect(screen.queryByText(/only on this device for now/)).not.toBeInTheDocument();
  });
});

describe('PostpartumDashboard mood check-in card and the EPDS screener', () => {
  const MOOD = 'Quick mood check-in';
  const setBirthDaysAgo = (n: number) => { h.records = [{ id: 'r1', birth_at: `${day(n)}T12:00:00.000Z` }]; };

  it('shows the card when she has not checked in', async () => {
    setBirthDaysAgo(30);
    render(<PostpartumDashboard />);
    expect(await screen.findByText(MOOD)).toBeInTheDocument();
  });

  it('a recent EPDS screener clears the card, even with an older "I\'m doing OK"', async () => {
    setBirthDaysAgo(30);
    localStorage.setItem('postpartum:u1:ppd-checkin', day(25));
    localStorage.setItem('womanie_epds_history_u1', JSON.stringify([{ date: day(20), total: 3, answers: [] }, { date: day(3), total: 4, answers: [] }]));
    render(<PostpartumDashboard />);
    await screen.findByText(/weeks postpartum/);
    expect(screen.queryByText(MOOD)).not.toBeInTheDocument();
  });

  it('an old EPDS screener does not clear it', async () => {
    setBirthDaysAgo(60);
    localStorage.setItem('womanie_epds_history_u1', JSON.stringify([{ date: day(40), total: 3, answers: [] }]));
    render(<PostpartumDashboard />);
    expect(await screen.findByText(MOOD)).toBeInTheDocument();
  });

  it.each([27 * 7, 40 * 7, 52 * 7])('still shows the card %i days after the birth (to 12 months, NICE CG192)', async (n) => {
    setBirthDaysAgo(n);
    render(<PostpartumDashboard />);
    expect(await screen.findByText(MOOD)).toBeInTheDocument();
  });

  it('no card from week 53', async () => {
    setBirthDaysAgo(53 * 7 + 1);
    render(<PostpartumDashboard />);
    await screen.findByText(/weeks postpartum/);
    expect(screen.queryByText(MOOD)).not.toBeInTheDocument();
  });

  it('submitting the screener further down the page clears the card at once', async () => {
    setBirthDaysAgo(30);
    render(<PostpartumDashboard />);
    expect(await screen.findByText(MOOD)).toBeInTheDocument();
    localStorage.setItem('womanie_epds_history_u1', JSON.stringify([{ date: day(0), total: 2, answers: [] }]));
    act(() => emitEpdsSaved());
    await waitFor(() => expect(screen.queryByText(MOOD)).not.toBeInTheDocument());
  });
});
