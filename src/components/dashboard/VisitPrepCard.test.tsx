import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const authUser = { id: 'u1' };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));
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
import { appendVisitQuestions, parseAppendRequest } from '../../../api/_lib/visit-questions-append';
import { memoryVisitQuestionsStore } from '../../../api/_lib/visit-questions-memory-store';

// Adding her own question and the first save go to POST
// /api/me/visit-questions, served by the real server merge on an
// in-memory copy of `rows` (made at the first save).
let server: ReturnType<typeof memoryVisitQuestionsStore> | null = null;
function mockAppointments(appointments: unknown[]) {
  server = null;
  global.fetch = vi.fn(async (url: string, init?: { body?: string }) => {
    if (url === '/api/me/visit-questions') {
      server ??= memoryVisitQuestionsStore(Object.fromEntries(rows.map(r => [r.appointment_id, r.questions])), 'u1');
      const req = parseAppendRequest(JSON.parse(String(init?.body)));
      const r = req ? await appendVisitQuestions(server.store, 'u1', req) : { ok: false };
      return { ok: r.ok, json: async () => r };
    }
    return { ok: true, json: async () => ({ appointments }) };
  }) as unknown as typeof fetch;
}
const posted = () => vi.mocked(global.fetch).mock.calls.filter(c => c[0] === '/api/me/visit-questions');


describe('VisitPrepCard: questions to bring', () => {
  beforeEach(() => { rows = []; upsert.mockClear(); localStorage.clear(); });

  it('with no visit booked she can add her own question; it is saved to her account', async () => {
    mockAppointments([]);
    render(<VisitPrepCard mode="menstrual-cycle" />);
    const box = await screen.findByRole('textbox', { name: 'Add your own question' });
    expect(screen.getByText(/saved to your account, ready for your next visit/)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'Can I take ibuprofen for cramps?' } });
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    await waitFor(() => expect(server?.list('unscheduled')).toEqual([expect.objectContaining({ text: 'Can I take ibuprofen for cramps?', asked: false })]));
    expect(upsert).not.toHaveBeenCalled();
    expect(await screen.findByText('Can I take ibuprofen for cramps?')).toBeInTheDocument();
  });

  it('her own question can be removed again without a visit', async () => {
    mockAppointments([]);
    rows = [{ appointment_id: 'unscheduled', questions: [{ id: 'own:1', text: 'Is my iron ok?', asked: false }] }];
    render(<VisitPrepCard mode="menstrual-cycle" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove question: Is my iron ok?' }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(JSON.parse(String(posted()[0][1]?.body))).toMatchObject({ appointmentId: 'unscheduled', ops: [{ op: 'remove', id: 'own:1' }] });
    await waitFor(() => expect(server?.list('unscheduled')).toEqual([]));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('ticking a saved question while another tab adds one: both are kept (no whole-list write)', async () => {
    const day = 86_400_000;
    mockAppointments([{ id: 'next', scheduled_at: new Date(Date.now() + 5 * day).toISOString(), status: 'scheduled', doctor_name: 'Dr. B' }]);
    rows = [{ appointment_id: 'next', questions: [{ id: 'a', text: 'Is my iron ok?', asked: false }, { id: 'b', text: 'Vitamin D?', asked: false }] }];
    render(<VisitPrepCard mode="menstrual-cycle" />);
    expect(await screen.findByText('Is my iron ok?')).toBeInTheDocument();
    server = memoryVisitQuestionsStore(Object.fromEntries(rows.map(r => [r.appointment_id, r.questions])), 'u1');
    await appendVisitQuestions(server.store, 'u1', { appointmentId: 'next', items: [{ id: 'own:x', text: 'From my phone' }] });
    // A checkbox named by its question (A11Y 2026-12-22).
    const tick = screen.getByRole('checkbox', { name: 'Asked: Is my iron ok?' });
    expect(tick).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole('button', { name: 'Remove question: Vitamin D?' }));
    await waitFor(() => expect(server?.list('next')?.map(q => q.id)).toEqual(['a', 'own:x']));
    expect(server?.list('next')?.[0].asked).toBe(true);
    expect(await screen.findByText('From my phone')).toBeInTheDocument();
    expect(upsert).not.toHaveBeenCalled();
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
    await waitFor(() => expect(server?.list('next')).not.toBeNull());
    expect(server?.list('next')?.[0].text).toBe('Should I check vitamin D?');
  });

  it("the first save to a visit moves her unscheduled questions, but not one another tab added meanwhile", async () => {
    const day = 86_400_000;
    mockAppointments([{ id: 'next', scheduled_at: new Date(Date.now() + 5 * day).toISOString(), status: 'scheduled', doctor_name: 'Dr. B' }]);
    rows = [{ appointment_id: 'unscheduled', questions: [{ id: 'own:1', text: 'Is my iron ok?', asked: false }] }];
    render(<VisitPrepCard mode="menstrual-cycle" />);
    expect(await screen.findByText('Is my iron ok?')).toBeInTheDocument();
    // Another tab adds to the unscheduled list after this card loaded.
    server = memoryVisitQuestionsStore(Object.fromEntries(rows.map(r => [r.appointment_id, r.questions])), 'u1');
    await appendVisitQuestions(server.store, 'u1', { appointmentId: 'unscheduled', items: [{ id: 'own:2', text: 'From my phone' }] });
    fireEvent.click(screen.getByRole('button', { name: /Save for my visit/ }));
    await waitFor(() => expect(server?.list('next')).not.toBeNull());
    expect(server?.list('next')?.[0].text).toBe('Is my iron ok?');
    expect(server?.list('unscheduled')?.map(q => q.text)).toEqual(['From my phone']);
    expect(upsert).not.toHaveBeenCalled();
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
