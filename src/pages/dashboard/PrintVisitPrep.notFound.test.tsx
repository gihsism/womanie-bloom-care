import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', name: 'Anna' } }) }));
// A chainable query stub: every builder call returns itself; awaiting it gives no rows.
function query() {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'in', 'gte', 'maybeSingle']) q[m] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(res);
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: () => query() } }));

import PrintVisitPrep, { prepVisitLookup } from './PrintVisitPrep';

function renderAt(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/dashboard/appointments/${id}/prep`]}>
      <Routes><Route path="/dashboard/appointments/:id/prep" element={<PrintVisitPrep />} /></Routes>
    </MemoryRouter>,
  );
}

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

describe('visit prep with a visit that is not hers', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      appointments: [{ id: 'apt-1', scheduled_at: '2026-12-20T09:00:00Z', doctor_name: 'Meier', doctor_title: 'Dr.' }],
    }), { status: 200 })) as typeof fetch;
  });

  it('says the visit was not found instead of printing a sheet', async () => {
    renderAt('xyz');
    expect(await screen.findByRole('heading', { name: 'Visit not found' })).toBeInTheDocument();
    expect(screen.getByText('Back to Visits')).toBeInTheDocument();
    expect(screen.queryByText('Prep sheet for this visit')).toBeNull();
  });

  it('still prints the sheet for one of her visits', async () => {
    renderAt('apt-1');
    expect(await screen.findByText('Prep sheet for this visit')).toBeInTheDocument();
    expect(screen.queryByText('Visit not found')).toBeNull();
  });
});

describe('prepVisitLookup', () => {
  it('is missing only when her list loaded without that visit', () => {
    expect(prepVisitLookup(true, ['a', 'b'], 'b')).toBe('found');
    expect(prepVisitLookup(true, [7], '7')).toBe('found');
    expect(prepVisitLookup(true, ['a'], 'zzz')).toBe('missing');
    expect(prepVisitLookup(true, ['a'], undefined)).toBe('missing');
  });

  it('does not claim "not found" when the list could not load (offline)', () => {
    expect(prepVisitLookup(false, [], 'apt-1')).toBe('unknown');
  });
});
