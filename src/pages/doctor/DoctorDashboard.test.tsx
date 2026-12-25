import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The dashboard reads its visits and patient links from the doctor routes
// (/api/doctors/appointments, /api/doctors/connections), never through the
// generic /api/db (db.from('appointments' | 'doctor_patient_connections')).

const tablesRead: string[] = [];
vi.mock('@/integrations/db/client', () => {
  const chain = (): Record<string, unknown> => {
    const c: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) c[m] = () => c;
    c.maybeSingle = async () => ({ data: null, error: null });
    c.then = (ok: (v: unknown) => unknown) => ok({ data: [], error: null });
    return c;
  };
  return { db: { from: (t: string) => { tablesRead.push(t); return chain(); } } };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'doc1' } }) }));
vi.mock('@/hooks/useRequireRole', () => ({ useRequireRole: () => ({ loading: false, hasRole: true }) }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));

// The child screens are stubs that print what the dashboard hands them.
type P = { appointments?: Array<{ id: string }>; patients?: Array<{ patient_id: string; patient_full_name?: string | null }> };
vi.mock('@/components/doctor/DoctorAppointments', () => ({ default: () => null }));
vi.mock('@/components/doctor/DoctorDaySchedule', () => ({ default: () => null }));
vi.mock('@/components/doctor/DoctorTodayList', () => ({
  default: ({ appointments, patients }: P) => (
    <div>
      <p data-testid="appts">{(appointments ?? []).map(a => a.id).join(',')}</p>
      <p data-testid="patients">{(patients ?? []).map(p => p.patient_full_name ?? p.patient_id).join(',')}</p>
    </div>
  ),
}));
vi.mock('@/components/doctor/DoctorPatientList', () => ({ default: () => null }));
vi.mock('@/components/doctor/DoctorProfileEditor', () => ({ default: () => null }));
vi.mock('@/components/doctor/ConsultationSettings', () => ({ default: () => null }));
vi.mock('@/components/doctor/BookingAlerts', () => ({ default: () => null }));
vi.mock('@/components/doctor/DoctorSetupChecklist', () => ({ default: () => null }));
vi.mock('@/components/doctor/AddPatientForm', () => ({ default: () => null }));

import DoctorDashboard from './DoctorDashboard';

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  tablesRead.length = 0;
});

describe('DoctorDashboard reads', () => {
  it('visits and patients come from the doctor routes, not /api/db', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/doctors/appointments') return ok({ appointments: [{ id: 'ap1', patient_id: 'p1', scheduled_at: '2026-12-30T09:00:00Z', status: 'scheduled', consultation_type: 'video', duration: 30, notes: null }] });
      if (url === '/api/doctors/connections') return ok({ connections: [{ id: 'c1', patient_id: 'p1', status: 'approved', created_at: '2026-01-01', connection_type: 'primary', patient_full_name: 'Lena' }] });
      return { ok: false, status: 404, json: async () => ({}) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<MemoryRouter><DoctorDashboard /></MemoryRouter>);

    await waitFor(() => expect(screen.getByTestId('appts').textContent).toBe('ap1'));
    expect(screen.getByTestId('patients').textContent).toBe('Lena');
    const urls = fetchMock.mock.calls.map(c => c[0]);
    expect(urls).toContain('/api/doctors/appointments');
    expect(urls).toContain('/api/doctors/connections');
    expect(tablesRead).not.toContain('appointments');
    expect(tablesRead).not.toContain('doctor_patient_connections');
  });

  it('a failing route does not fall back to /api/db', async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    render(<MemoryRouter><DoctorDashboard /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('appts')).toBeTruthy());
    expect(screen.getByTestId('appts').textContent).toBe('');
    expect(tablesRead).not.toContain('appointments');
    expect(tablesRead).not.toContain('doctor_patient_connections');
  });
});
