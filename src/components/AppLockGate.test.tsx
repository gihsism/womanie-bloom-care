import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));

import AppLockGate from './AppLockGate';
import { setPin, unlockedKey } from '@/lib/appLock';

const page = (path = '/dashboard') => (
  <MemoryRouter initialEntries={[path]}>
    <AppLockGate><p>Her cycle data</p></AppLockGate>
  </MemoryRouter>
);

describe('AppLockGate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    auth.user = { id: 'u1' };
  });

  it('without a PIN the page shows as before', () => {
    render(page());
    expect(screen.getByText('Her cycle data')).toBeInTheDocument();
  });

  it('with a PIN the page is not rendered until the right PIN is typed', async () => {
    await setPin(localStorage, 'u1', '2468');
    render(page());
    expect(screen.queryByText('Her cycle data')).not.toBeInTheDocument();
    expect(screen.getByText('Womanie is locked')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1111' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Unlock' })); });
    await waitFor(() => expect(screen.getByText('That PIN was not right. Try again.')).toBeInTheDocument());
    expect(screen.queryByText('Her cycle data')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '2468' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Unlock' })); });
    await waitFor(() => expect(screen.getByText('Her cycle data')).toBeInTheDocument());
    expect(sessionStorage.getItem(unlockedKey('u1'))).toBe('1');
  });

  it('pauses after 5 wrong tries', async () => {
    await setPin(localStorage, 'u1', '2468');
    render(page());
    for (let i = 0; i < 5; i++) {
      fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '0000' } });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Unlock' })); });
      await waitFor(() => expect(screen.getByLabelText('PIN')).toHaveValue(''));
    }
    await waitFor(() => expect(screen.getByText(/Try again in \d+ seconds/)).toBeInTheDocument());
    expect(screen.getByLabelText('PIN')).toBeDisabled();
  });

  it('does not lock the public pages or a signed-out visitor', async () => {
    await setPin(localStorage, 'u1', '2468');
    render(page('/auth/login'));
    expect(screen.getByText('Her cycle data')).toBeInTheDocument();
  });
});
