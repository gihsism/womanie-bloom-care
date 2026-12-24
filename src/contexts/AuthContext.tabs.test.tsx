import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/account-data', () => ({ syncAccountData: vi.fn().mockResolvedValue({ ok: true }) }));

import { AuthProvider, useAuth, RECHECK_MIN_MS } from './AuthContext';
import { SESSION_CACHE_KEY } from '@/lib/sessionCache';

function Probe() {
  const { loading, user } = useAuth();
  return <p>{loading ? 'loading' : user ? 'signed-in' : 'signed-out'}</p>;
}

// Signed out in another tab / session expired while the tab was hidden
// (QA 2026-12-24): this tab must notice and stop showing her data.
describe('AuthProvider: sign-out in another tab and expiry in the background', () => {
  const realFetch = globalThis.fetch;
  const realLocation = window.location;
  let assign: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    assign = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, pathname: '/dashboard', assign } });
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  });

  const serverSays = (signedIn: () => boolean) => {
    const f = vi.fn().mockImplementation(async () => ({
      status: 200,
      json: async () => ({ user: signedIn() ? { id: 'u1', email: 'a@b.c' } : null }),
    }));
    globalThis.fetch = f as unknown as typeof fetch;
    return f;
  };

  it('another tab clearing the saved session makes this tab ask the server and sign out', async () => {
    let signedIn = true;
    serverSays(() => signedIn);
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('signed-in')).toBeTruthy());
    signedIn = false;
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_CACHE_KEY, oldValue: '{"id":"u1"}', newValue: null }));
    });
    await waitFor(() => expect(screen.getByText('signed-out')).toBeTruthy());
    // ...and leaves for the login page with a full load, so no screen keeps her data.
    expect(assign).toHaveBeenCalledWith('/auth/login');
  });

  it('a first visit with no session does not redirect (public pages)', async () => {
    serverSays(() => false);
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('signed-out')).toBeTruthy());
    expect(assign).not.toHaveBeenCalled();
  });

  it('other storage keys do not trigger a check', async () => {
    const f = serverSays(() => true);
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('signed-in')).toBeTruthy());
    const calls = f.mock.calls.length;
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'womanie_theme', newValue: null })); });
    expect(f.mock.calls.length).toBe(calls);
  });

  it('coming back to the tab re-checks (at most once a minute) and signs out an expired session', async () => {
    let signedIn = true;
    const f = serverSays(() => signedIn);
    const now = vi.spyOn(Date, 'now');
    let t = 1_000_000;
    now.mockImplementation(() => t);
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText('signed-in')).toBeTruthy());
    const calls = f.mock.calls.length;
    // Back within a minute: no extra request.
    t += 10_000;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(f.mock.calls.length).toBe(calls);
    // Later, with the session gone on the server.
    signedIn = false;
    t += RECHECK_MIN_MS + 1;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(screen.getByText('signed-out')).toBeTruthy());
    expect(f.mock.calls.length).toBe(calls + 1);
    now.mockRestore();
  });
});

describe('AuthProvider: a re-check that finds the same user changes nothing', () => {
  it('keeps the same user object and does not sync again', async () => {
    const { syncAccountData } = await import('@/lib/account-data');
    vi.mocked(syncAccountData).mockClear();
    globalThis.fetch = vi.fn().mockImplementation(async () => ({
      status: 200, json: async () => ({ user: { id: 'u1', email: 'a@b.c' } }),
    })) as unknown as typeof fetch;
    const seen: unknown[] = [];
    function Grab() { const { user } = useAuth(); if (user) seen.push(user); return null; }
    render(<AuthProvider><Grab /></AuthProvider>);
    await waitFor(() => expect(seen.length).toBeGreaterThan(0));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SESSION_CACHE_KEY, newValue: null })); });
    await new Promise(r => setTimeout(r, 20));
    expect(new Set(seen).size).toBe(1);
    expect(syncAccountData).toHaveBeenCalledTimes(1);
  });
});
