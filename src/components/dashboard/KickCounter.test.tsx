import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const h = vi.hoisted(() => ({
  remove: vi.fn(async () => true),
  removePending: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/hooks/useLifeEvents', () => ({ importLocalOnce: async () => {} }));
vi.mock('@/hooks/useOfflineLifeEvents', () => ({
  useOfflineLifeEvents: () => ({
    events: [{ id: 'ev-1', occurred_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T10:20:00Z', data: { count: 10, taps: [] } }],
    pending: [{ localId: 'loc-1', occurred_at: '2026-12-02T10:00:00Z', ended_at: '2026-12-02T10:30:00Z', data: { count: 10, taps: [] } }],
    addOrQueue: vi.fn(),
    remove: h.remove,
    removePending: h.removePending,
    error: null,
  }),
}));

import KickCounter from './KickCounter';

beforeEach(() => { h.remove.mockClear(); h.removePending.mockClear(); localStorage.clear(); });

describe('KickCounter sessions', () => {
  it('each session has a remove button: a synced one is deleted from the account', () => {
    render(<KickCounter />);
    const buttons = screen.getAllByRole('button', { name: /Remove this session/ });
    expect(buttons).toHaveLength(2);
    // Newest first: the unsynced one (2 Dec) is first, the synced one second.
    fireEvent.click(buttons[1]);
    expect(h.remove).toHaveBeenCalledWith('ev-1');
    expect(h.removePending).not.toHaveBeenCalled();
  });

  it('a session still waiting on the device is taken off the queue', () => {
    render(<KickCounter />);
    fireEvent.click(screen.getAllByRole('button', { name: /Remove this session/ })[0]);
    expect(h.removePending).toHaveBeenCalledWith('loc-1');
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('the movement count is announced as it goes up, and an unsynced session says so', () => {
    render(<KickCounter />);
    expect(screen.getByRole('img', { name: 'Not synced yet' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start counting' }));
    fireEvent.click(screen.getByRole('button', { name: /Tap for each movement/ }));
    const live = screen.getByText(/of \d+ movements/).parentElement!;
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent(/^1of/);
  });
});
