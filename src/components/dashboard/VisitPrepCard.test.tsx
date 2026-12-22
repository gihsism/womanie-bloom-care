import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const authUser = { id: 'u1' };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/lib/data-events', () => ({ onHealthDataChange: () => () => {} }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/account-data', () => ({ useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }), pushAccountData: vi.fn() }));
const healthCtx = { tshOutOfRange: false, labs: {}, pcosLhFshPattern: false, amhAssessment: null, age: null };
vi.mock('@/hooks/useUserHealthContext', () => ({
  useUserHealthContext: () => healthCtx,
}));

// Stored visit_questions rows for this test; every other table is empty.
let rows: Array<{ appointment_id: string; questions: unknown }> = [];
const upsert = vi.fn(async (_row: unknown, _opts?: unknown) => ({ error: null }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const result = { data: table === 'visit_questions' ? rows : [], error: null };
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'gte']) chain[k] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok);
      chain.upsert = (row: unknown, opts: unknown) => upsert(row, opts);
      return chain;
    },
  },
}));

import VisitPrepCard from './VisitPrepCard';

function mockAppointments(appointments: unknown[]) {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ appointments }) }) as unknown as typeof fetch;
}

const lastSaved = () => {
  const row = upsert.mock.calls.at(-1)?.[0] as { appointment_id: string; questions: string };
  return { appointment_id: row.appointment_id, questions: JSON.parse(row.questions) as Array<{ text: string }> };
};

describe('VisitPrepCard: questions to bring', () => {
  beforeEach(() => { rows = []; upsert.mockClear(); localStorage.clear(); });

  it('with no visit booked she can add her own question; it is saved to her account', async () => {
    mockAppointments([]);
    render(<VisitPrepCard mode="menstrual-cycle" />);
    const box = await screen.findByRole('textbox', { name: 'Add your own question' });
    expect(screen.getByText(/saved to your account, ready for your next visit/)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'Can I take ibuprofen for cramps?' } });
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(lastSaved()).toEqual({ appointment_id: 'unscheduled', questions: [expect.objectContaining({ text: 'Can I take ibuprofen for cramps?', asked: false })] });
    expect(await screen.findByText('Can I take ibuprofen for cramps?')).toBeInTheDocument();
  });

  it('her own question can be removed again without a visit', async () => {
    mockAppointments([]);
    rows = [{ appointment_id: 'unscheduled', questions: [{ id: 'own:1', text: 'Is my iron ok?', asked: false }] }];
    render(<VisitPrepCard mode="menstrual-cycle" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove question: Is my iron ok?' }));
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(lastSaved()).toEqual({ appointment_id: 'unscheduled', questions: [] });
  });

  it('questions not asked at an earlier visit come back, marked, and are saved to the next visit', async () => {
    const day = 86_400_000;
    mockAppointments([
      { id: 'past', scheduled_at: new Date(Date.now() - 20 * day).toISOString(), status: 'completed', doctor_name: 'Dr. A' },
      { id: 'next', scheduled_at: new Date(Date.now() + 5 * day).toISOString(), status: 'scheduled', doctor_name: 'Dr. B' },
    ]);
    rows = [{ appointment_id: 'past', questions: [
      { id: 'a', text: 'Do I need a smear test?', asked: true },
      { id: 'b', text: 'Should I check vitamin D?', asked: false },
    ] }];
    render(<VisitPrepCard mode="menstrual-cycle" />);
    expect(await screen.findByText('Should I check vitamin D?')).toBeInTheDocument();
    expect(screen.getByText('Not asked last time')).toBeInTheDocument();
    expect(screen.queryByText('Do I need a smear test?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Save for my visit/ }));
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    const saved = lastSaved();
    expect(saved.appointment_id).toBe('next');
    expect(saved.questions[0].text).toBe('Should I check vitamin D?');
  });
});

describe('VisitPrepCard: her visits could not be read', () => {
  beforeEach(() => { rows = []; upsert.mockClear(); toast.mockClear(); localStorage.clear(); });

  it('her own question is not saved to the unscheduled list as if no visit were booked', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch;
    render(<VisitPrepCard mode="menstrual-cycle" />);
    const box = await screen.findByRole('textbox', { name: 'Add your own question' });
    fireEvent.change(box, { target: { value: 'Can I take ibuprofen for cramps?' } });
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive', title: 'Could not save' })));
    expect(upsert).not.toHaveBeenCalled();
  });
});
