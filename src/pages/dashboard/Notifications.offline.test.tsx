import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10, offline: Notifications said "Nothing else to flag right
// now." although nothing could be checked.

const h = vi.hoisted(() => ({ offline: true, auth: { user: { id: 'u1' } } }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(h.offline ? { data: null, error: new TypeError('Failed to fetch') } : { data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));
vi.mock('@/components/dashboard/PendingConnections', () => ({ default: () => null }));
vi.mock('@/components/dashboard/ConnectedDoctors', () => ({ default: () => null }));
vi.mock('@/components/dashboard/DoctorNotesCard', () => ({ default: () => null }));
vi.mock('@/lib/documentFiles', () => ({ fetchDoctorSentDocuments: async () => [], recentDoctorDocuments: () => [] }));

import Notifications from './Notifications';

const realFetch = globalThis.fetch;
beforeEach(() => {
  h.offline = true;
  globalThis.fetch = vi.fn(async () => {
    if (h.offline) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ appointments: [] }), { status: 200 });
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

describe('Notifications when nothing can be checked', () => {
  it('says it could not check instead of "Nothing else to flag", and Try again checks again', async () => {
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't check for new notifications just now");
    expect(screen.queryByText(/Nothing else to flag/)).toBeNull();
    h.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing else to flag right now.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('only the visits check failing is still a failure', async () => {
    h.offline = false;
    globalThis.fetch = vi.fn(async () => new Response('down', { status: 500 })) as typeof fetch;
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing else to flag/)).toBeNull();
  });
});
