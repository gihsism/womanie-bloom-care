import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10: a doctor who used the main "Log in" landed in the patient
// app's privacy-consent screen instead of the doctor portal.

const h = vi.hoisted(() => ({ role: null as { role: string } | null, fail: false }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/lib/platform', () => ({ isNativeApp: () => false }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq']) chain[m] = () => chain;
      chain.maybeSingle = () => (h.fail ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ data: h.role, error: null }));
      return chain;
    },
  },
}));

import PatientLogIn from './PatientLogIn';

const realLocation = window.location;
let href = '';
beforeEach(() => {
  h.role = null; h.fail = false; href = '';
  localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, user: { id: 'u1' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, set href(v: string) { href = v; }, get href() { return href; } } });
});
afterEach(() => { Object.defineProperty(window, 'location', { configurable: true, value: realLocation }); vi.restoreAllMocks(); });

async function logIn() {
  render(<MemoryRouter><PatientLogIn /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'dr@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pw-123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log In' }));
  await waitFor(() => expect(href).not.toBe(''));
}

describe('main Log in page: where each account lands', () => {
  it('a doctor goes to the doctor portal', async () => {
    h.role = { role: 'doctor' };
    await logIn();
    expect(href).toBe('/doctor/dashboard');
  });
  it('a patient goes to Home', async () => {
    await logIn();
    expect(href).toBe('/dashboard');
  });
  it('if the role check fails, Home as before', async () => {
    h.fail = true;
    await logIn();
    expect(href).toBe('/dashboard');
  });
});
