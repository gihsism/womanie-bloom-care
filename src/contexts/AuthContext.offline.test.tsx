import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/account-data', () => ({ syncAccountData: vi.fn().mockResolvedValue({ ok: true }) }));

import { AuthProvider, useAuth } from './AuthContext';
import { OfflineIndicator } from '@/components/OfflineIndicator';
import { SESSION_CACHE_KEY } from '@/lib/sessionCache';

// Offline start of a signed-in user: a session check that cannot reach the
// server keeps her in the app on the session saved on this device, with
// the offline banner; only the server saying "no user" (or 401) signs her out.

function Probe() {
  const { loading, user, offline } = useAuth();
  return <p data-testid="probe">{loading ? 'loading' : `${user ? `user:${user.id}` : 'none'}${offline ? ' offline' : ''}`}</p>;
}

const app = () => render(<AuthProvider><OfflineIndicator /><Probe /></AuthProvider>);
const probe = () => screen.getByTestId('probe').textContent;
const saved = { id: 'u1', email: 'ux@womanie.test', name: 'Ux', consentRequired: false };
const reply = (status: number, body: unknown) =>
  ({ status, ok: status < 400, json: async () => body }) as unknown as Response;

describe('AuthProvider when the session check fails', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { globalThis.fetch = realFetch; });

  it('a confirmed session is saved on the device', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(reply(200, { user: saved })) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('user:u1'));
    expect(JSON.parse(localStorage.getItem(SESSION_CACHE_KEY)!).id).toBe('u1');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('no network: keeps her signed in with the saved session and shows the offline banner', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('user:u1 offline'));
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);
    expect(localStorage.getItem(SESSION_CACHE_KEY)).not.toBeNull();
  });

  it('server error or a non-JSON page (captive portal) counts as offline too', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    globalThis.fetch = vi.fn().mockResolvedValue(reply(503, {})) as unknown as typeof fetch;
    const first = app();
    await waitFor(() => expect(probe()).toBe('user:u1 offline'));
    first.unmount();

    globalThis.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } }) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('user:u1 offline'));
  });

  it('no network and nothing saved: signed out, as before', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('none'));
  });

  it('the server says "no user" (expired or revoked session): signed out and the saved copy deleted', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    globalThis.fetch = vi.fn().mockResolvedValue(reply(200, { user: null })) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('none'));
    expect(localStorage.getItem(SESSION_CACHE_KEY)).toBeNull();
  });

  it('a 401 signs her out and deletes the saved copy', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    globalThis.fetch = vi.fn().mockResolvedValue(reply(401, { error: 'unauthorized' })) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('none'));
    expect(localStorage.getItem(SESSION_CACHE_KEY)).toBeNull();
  });

  it('back online: the session is checked again and the banner clears', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(reply(200, { user: { ...saved, name: 'Fresh' } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('user:u1 offline'));
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(probe()).toBe('user:u1'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(JSON.parse(localStorage.getItem(SESSION_CACHE_KEY)!).name).toBe('Fresh');
  });

  it('back online but the session was revoked meanwhile: signed out', async () => {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(saved));
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(reply(200, { user: null })) as unknown as typeof fetch;
    app();
    await waitFor(() => expect(probe()).toBe('user:u1 offline'));
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(probe()).toBe('none'));
    expect(localStorage.getItem(SESSION_CACHE_KEY)).toBeNull();
  });
});
