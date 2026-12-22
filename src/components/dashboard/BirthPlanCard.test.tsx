import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
const stored = vi.hoisted(() => ({ row: null as null | { plan: unknown; shared_with_doctor: boolean } }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored.row, error: null }) }) }),
      upsert: () => { throw new Error('the birth plan is saved through POST /api/me/plan, never a whole-plan upsert'); },
    }),
  },
}));
// Saves go to POST /api/me/plan (a merge on the server, QA 2026-12-22).
// The stand-in answers with `reply(body)` (default: the plan as sent).
let reply: (body: Record<string, unknown>) => unknown = b => ({ plan: b.value, shared: b.shared, merged: false, created: false, triggerKept: false });
const upsert = vi.fn((body: Record<string, unknown>) => body);

import BirthPlanCard from './BirthPlanCard';

const savedNotes = () => upsert.mock.calls.map(c => (c[0].value as { notes: unknown }).notes);
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  expect(url).toBe('/api/me/plan');
  const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
  upsert(body);
  return new Response(JSON.stringify(reply(body)), { status: 200 });
});

describe('BirthPlanCard', () => {
  beforeEach(() => {
    localStorage.clear(); upsert.mockClear(); navigate.mockReset(); fetchMock.mockClear();
    stored.row = null;
    reply = b => ({ plan: b.value, shared: b.shared, merged: false, created: false, triggerKept: false });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('a note typed just before "Print or save PDF" is saved to the account before the print page opens', async () => {
    render(<BirthPlanCard />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Pain relief/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pain relief: your own words' }), { target: { value: 'Warm water first' } });
    expect(upsert).not.toHaveBeenCalled(); // still inside the debounce
    fireEvent.click(screen.getByRole('button', { name: /Print or save PDF/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard/birth-plan/print'));
    expect(savedNotes().at(-1)).toEqual({ pain: 'Warm water first' });
    expect(upsert.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
  });

  it('a change still waiting for its debounce is saved when the card unmounts', async () => {
    const { unmount } = render(<BirthPlanCard />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Feeding/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Feeding: your own words' }), { target: { value: 'Skin to skin' } });
    unmount();
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(savedNotes()[0]).toEqual({ feeding: 'Skin to skin' });
  });

  it('sends the plan it loaded as the base, and shows what the server merged in from another device', async () => {
    stored.row = { plan: { v: 1, choices: {}, notes: { pain: 'Warm water first' } }, shared_with_doctor: true };
    // Meanwhile her partner's phone added a feeding note; the server merges it in.
    reply = b => ({ plan: { ...(b.value as object), notes: { ...(b.value as { notes: object }).notes, feeding: 'Skin to skin' } }, shared: true, merged: true, created: false, triggerKept: false });
    render(<BirthPlanCard />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Pain relief/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pain relief: your own words' }), { target: { value: 'Warm water, then gas' } });
    fireEvent.click(screen.getByRole('button', { name: /Print or save PDF/ }));
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    const body = upsert.mock.calls[0][0];
    expect(body.table).toBe('birth_plans');
    expect(body.base).toEqual({ v: 1, choices: {}, notes: { pain: 'Warm water first' } });
    expect(body.baseShared).toBe(true);
    expect(body.shared).toBe(true);
    expect(body).not.toHaveProperty('user_id'); // the server takes the session user
    await waitFor(() => expect(JSON.parse(localStorage.getItem('womanie_birth_plan_u1')!).notes)
      .toEqual({ pain: 'Warm water, then gas', feeding: 'Skin to skin' }));
  });
});
