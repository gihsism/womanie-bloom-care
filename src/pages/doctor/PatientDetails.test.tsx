import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'doc1' } }) }));
vi.mock('@/hooks/useRequireRole', () => ({ useRequireRole: () => ({ loading: false, hasRole: true }) }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/db/client', () => ({ db: { from: vi.fn() } }));

import PatientDetails from './PatientDetails';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/doctor/patient/:patientId" element={<PatientDetails />} />
      </Routes>
    </MemoryRouter>,
  );
}

const chart = {
  profile: { id: 'p1', full_name: 'Anna Muster', life_stage: 'conception', pregnancy_due_date: null, ivf_phase: null },
  healthSignals: [],
  documents: [],
  medicalData: [
    { id: 'm1', document_id: 'd1', title: 'TSH', value: 6.1, unit: 'mU/L', reference_range: '0.4-4', status: 'high', data_type: null, date_recorded: '2026-10-01', notes: null, raw_data: null },
  ],
  notes: [],
  appointments: [],
  periodRecords: [],
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('PatientDetails', () => {
  it('shows no chart data when the server refuses access (no approved connection)', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 403, ok: false, json: async () => ({}) }) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    expect(await screen.findByText(/don't have access to this chart/i)).toBeTruthy();
    expect(screen.queryByText('Anna Muster')).toBeNull();
    expect(screen.queryByText(/Write a note/)).toBeNull();
  });

  it('a server error is not shown as "no access": the doctor gets a retry (QA 2026-12-24)', async () => {
    let serverDown = true;
    const fetchMock = vi.fn().mockImplementation(async (url: string) =>
      serverDown && String(url).startsWith('/api/doctors/patient?')
        ? { status: 500, ok: false, json: async () => ({ error: 'Failed to load patient data' }) }
        : { status: 200, ok: true, json: async () => chart });
    global.fetch = fetchMock as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    expect(await screen.findByText(/couldn't load this chart/i)).toBeTruthy();
    expect(screen.queryByText(/don't have access to this chart/i)).toBeNull();
    serverDown = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Anna Muster')).toBeTruthy();
  });

  it('a network failure is also offered a retry, not "no access"', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    expect(await screen.findByText(/couldn't load this chart/i)).toBeTruthy();
    expect(screen.queryByText(/don't have access to this chart/i)).toBeNull();
  });

  it('opens with a one-screen summary and plain stage name', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => chart }) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    expect(await screen.findByText('Anna Muster')).toBeTruthy();
    // Plain stage name in the header and again in the "Before the visit" brief.
    expect(screen.getAllByText(/Trying to conceive/).length).toBe(2);
    expect(screen.getByText('Before the visit')).toBeTruthy();
    expect(screen.getByText('1 result out of range')).toBeTruthy();
  });

  it('chart tabs are a named tab list; a Summary row that opens a tab moves focus to that tab', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => chart }) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    expect(await screen.findByRole('tablist', { name: 'Patient chart' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to patients' })).toHaveAttribute('href', '/doctor/dashboard');
    fireEvent.click(screen.getByRole('button', { name: /1 result out of range/ }));
    const results = screen.getByRole('tab', { name: 'Results' });
    await waitFor(() => expect(results).toHaveFocus());
    expect(results).toHaveAttribute('aria-selected', 'true');
  });

  it('"Write a note" opens the note form from the Summary tab (regression)', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => chart }) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1');
    fireEvent.click(await screen.findByRole('button', { name: /Write a note/ }));
    await waitFor(() => expect(screen.getByText('New note')).toBeTruthy());
    expect(screen.getByLabelText('Title')).toBeTruthy();
  });

  it('?addNote=visit pre-fills the title', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => chart }) as unknown as typeof fetch;
    renderAt('/doctor/patient/p1?addNote=visit&date=2026-11-20');
    const title = (await screen.findByLabelText('Title')) as HTMLInputElement;
    expect(title.value).toMatch(/^Visit on /);
  });

  // Revoking takes effect on the server at once, but an open chart kept
  // everything on screen until the doctor reloaded (QA 2026-12-24).
  describe('access ends while the chart is open', () => {
    const approved = (yes: boolean) => ({ connections: yes ? [{ patient_id: 'p1', status: 'approved' }] : [] });

    it('coming back to the tab after she revoked clears the chart', async () => {
      let shared = true;
      global.fetch = vi.fn().mockImplementation(async (url: string) =>
        String(url) === '/api/doctors/connections'
          ? { status: 200, ok: true, json: async () => approved(shared) }
          : shared ? { status: 200, ok: true, json: async () => chart } : { status: 403, ok: false, json: async () => ({}) }) as unknown as typeof fetch;
      renderAt('/doctor/patient/p1');
      expect(await screen.findByText('Anna Muster')).toBeTruthy();
      shared = false;
      fireEvent(window, new Event('focus'));
      expect(await screen.findByText(/no longer shares her chart with you/i)).toBeTruthy();
      expect(screen.queryByText('Anna Muster')).toBeNull();
      expect(screen.queryByText(/TSH/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Write a note/ })).toBeNull();
    });

    it('a still-approved connection, a server error or no network keep the chart', async () => {
      let mode: 'ok' | 'error' | 'offline' = 'ok';
      global.fetch = vi.fn().mockImplementation(async (url: string) => {
        if (String(url) !== '/api/doctors/connections') return { status: 200, ok: true, json: async () => chart };
        if (mode === 'offline') throw new TypeError('Failed to fetch');
        return mode === 'error'
          ? { status: 500, ok: false, json: async () => ({}) }
          : { status: 200, ok: true, json: async () => approved(true) };
      }) as unknown as typeof fetch;
      renderAt('/doctor/patient/p1');
      expect(await screen.findByText('Anna Muster')).toBeTruthy();
      for (const m of ['ok', 'error', 'offline'] as const) {
        mode = m;
        fireEvent(window, new Event('focus'));
        await waitFor(() => expect((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
          .filter(([u]) => u === '/api/doctors/connections').length).toBeGreaterThan(0));
      }
      await new Promise(r => setTimeout(r, 0));
      expect(screen.getByText('Anna Muster')).toBeTruthy();
      expect(screen.queryByText(/no longer shares/i)).toBeNull();
    });

    it('asks again every 30 seconds while the tab is open', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        let shared = true;
        global.fetch = vi.fn().mockImplementation(async (url: string) =>
          String(url) === '/api/doctors/connections'
            ? { status: 200, ok: true, json: async () => approved(shared) }
            : shared ? { status: 200, ok: true, json: async () => chart } : { status: 403, ok: false, json: async () => ({}) }) as unknown as typeof fetch;
        renderAt('/doctor/patient/p1');
        expect(await screen.findByText('Anna Muster')).toBeTruthy();
        shared = false;
        await vi.advanceTimersByTimeAsync(30_000);
        expect(await screen.findByText(/no longer shares her chart with you/i)).toBeTruthy();
        expect(screen.queryByText('Anna Muster')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('a 403 on reload after she revoked says access ended, not "approve first"', async () => {
      let shared = true;
      global.fetch = vi.fn().mockImplementation(async (url: string) =>
        String(url).startsWith('/api/doctors/patient?') && !shared
          ? { status: 403, ok: false, json: async () => ({}) }
          : String(url) === '/api/doctors/connections'
            ? { status: 200, ok: true, json: async () => approved(true) }
            : { status: 200, ok: true, json: async () => chart }) as unknown as typeof fetch;
      renderAt('/doctor/patient/p1');
      expect(await screen.findByText('Anna Muster')).toBeTruthy();
      shared = false;
      // The Trends tab reads its own endpoint, which now answers 403 too.
      fireEvent.mouseDown(screen.getByRole('tab', { name: 'Trends' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Trends' }));
      expect(await screen.findByText(/no longer shares her chart with you/i)).toBeTruthy();
      expect(screen.queryByText('Anna Muster')).toBeNull();
    });
  });
});
