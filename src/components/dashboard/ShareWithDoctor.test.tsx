// QA 2026-12-24: offline, "Share with doctor" said "No active codes.
// Generate one to share." although she had codes; she could not tell a
// failed load from none.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ fail: true, deleted: false, auth: { user: { id: 'u1' } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/db/client', () => {
  const chain = (): unknown => new Proxy(() => {}, {
    get: (_t, k) => (k === 'then'
      ? (res: (v: unknown) => void) => res(h.fail
        ? { data: null, error: { message: 'Failed to fetch' } }
        : { data: h.deleted ? [] : [{ id: 'c1', code: 'ABC123', expires_at: new Date(Date.now() + 3_600_000).toISOString(), is_used: false }], error: null })
      : () => { if (k === 'delete') h.deleted = true; return chain(); }),
  });
  return { db: { from: () => chain() } };
});

import ShareWithDoctor from './ShareWithDoctor';

beforeEach(() => { h.fail = true; h.deleted = false; });

describe('ShareWithDoctor', () => {
  it('a failed code list says so and retries, never "No active codes"', async () => {
    render(<ShareWithDoctor />);
    fireEvent.click(screen.getByRole('button', { name: 'Share with doctor' }));
    expect(await screen.findByText(/couldn't load your codes/)).toBeInTheDocument();
    expect(screen.queryByText(/No active codes/)).toBeNull();
    h.fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('ABC123')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel code ABC123' })).toBeInTheDocument();
  });

  // QA round 4 (live, 2026-12-24): after cancelling a code, focus fell to
  // the page behind the still-open dialog (a screen reader lost its place).
  it('after cancelling a code, focus goes to "Generate new code" inside the dialog', async () => {
    h.fail = false;
    render(<ShareWithDoctor />);
    fireEvent.click(screen.getByRole('button', { name: 'Share with doctor' }));
    const cancel = await screen.findByRole('button', { name: 'Cancel code ABC123' });
    cancel.focus();
    fireEvent.click(cancel);
    const yes = await screen.findByRole('button', { name: 'Cancel code' });
    yes.focus();
    fireEvent.click(yes);
    expect(await screen.findByText(/No active codes/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate new code' })).toHaveFocus());
  });
});
