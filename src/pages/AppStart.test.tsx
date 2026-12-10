import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { readFileSync } from 'node:fs';

// QA 2026-12-10: the installed app opened on the marketing page ("My
// Space", "Go to Dashboard"). It now starts at /start.

const h = vi.hoisted(() => ({ auth: { user: null as { id: string } | null, loading: false }, doctor: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/doctorAccount', () => ({ isDoctorAccount: () => Promise.resolve(h.doctor) }));

import AppStart from './AppStart';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const open = () => render(
  <MemoryRouter initialEntries={['/start']}>
    <Routes>
      <Route path="/start" element={<AppStart />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => { h.auth = { user: null, loading: false }; h.doctor = false; });

describe('installed app start page', () => {
  it('signed in: her dashboard', async () => {
    h.auth = { user: { id: 'u1' }, loading: false };
    open();
    expect((await screen.findByTestId('where')).textContent).toBe('/dashboard');
  });

  it('signed-in doctor: the doctor portal', async () => {
    h.auth = { user: { id: 'd1' }, loading: false };
    h.doctor = true;
    open();
    expect((await screen.findByTestId('where')).textContent).toBe('/doctor/dashboard');
  });

  it('signed out: the marketing page', async () => {
    open();
    expect((await screen.findByTestId('where')).textContent).toBe('/');
  });

  it('while the session is checked: waits, goes nowhere yet', () => {
    h.auth = { user: null, loading: true };
    open();
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('the manifest starts the app at /start and names the shortcut "Ask AI"', () => {
    const cfg = readFileSync(`${process.cwd()}/vite.config.ts`, 'utf8');
    expect(cfg).toMatch(/start_url: "\/start"/);
    expect(cfg).toMatch(/id: "\/"/);
    expect(cfg).toMatch(/name: "Ask AI"/);
    expect(cfg).not.toMatch(/AI Doctor/);
  });
});
