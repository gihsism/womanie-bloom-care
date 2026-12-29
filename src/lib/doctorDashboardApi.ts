import type { DoctorAppointment, DoctorPatientConnection } from './doctorDashboard';

// The doctor dashboard's two lists, read from the doctor routes (each
// sends a fixed set of fields), not the generic /api/db:
//   /api/doctors/connections   her patient links, incl. pending ones
//   /api/doctors/appointments  the visits booked with her
// null means the read failed, so the caller keeps what it already shows.

async function getList<T>(url: string, key: string): Promise<T[] | null> {
  try {
    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) return null;
    const body = (await resp.json()) as Record<string, unknown> | null;
    const list = body?.[key];
    return Array.isArray(list) ? (list as T[]) : null;
  } catch {
    return null;
  }
}

export const loadDoctorConnections = () =>
  getList<DoctorPatientConnection>('/api/doctors/connections', 'connections');

export const loadDoctorAppointments = () =>
  getList<DoctorAppointment>('/api/doctors/appointments', 'appointments');
