import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler, { APPOINTMENT_KEYS, doctorVisibleNotes } from './appointments';
import { getAuthUser } from '../../_lib/auth.js';

// /api/doctors/appointments: the doctor dashboard's visit list. The mocked
// database applies the route's own WHERE (doctor_id = $1 and the doctor
// role still held) to a small table, so "own vs other doctor" and
// "revoked" are checked on the rows that come back, not only on the SQL.

const DOC_A = { id: 'doc_a', email: 'a@test.com', sessionId: 's_a' };
const DOC_B = { id: 'doc_b', email: 'b@test.com', sessionId: 's_b' };

// Columns that must never reach the doctor's browser from this route.
const LEAK = {
  doctor_id: 'x', payment_intent_id: 'pi_123', payment_status: 'paid',
  meeting_url: 'https://meet.example/secret', created_at: '2026-01-01', updated_at: '2026-01-02',
  secret_col: 'LEAKED',
};

type Row = Record<string, unknown>;
let roles: Row[];
let appointments: Row[];

function fakeDb(sql: string, params: unknown[]): Row[] {
  if (!/FROM appointments a/.test(sql)) return [];
  const me = params[0];
  const hasRole = /EXISTS \(SELECT 1 FROM user_roles r WHERE r\.user_id = a\.doctor_id AND r\.role = 'doctor'\)/.test(sql);
  return appointments
    .filter(a => a.doctor_id === me)
    .filter(a => !hasRole || roles.some(r => r.user_id === a.doctor_id && r.role === 'doctor'))
    // The real query returns every selected column; pad with the rest of
    // the row so a SELECT * would show up here.
    .map(a => ({ ...LEAK, ...a }));
}

function mockRes() {
  let status = 200;
  const body: { _status: number; _body: unknown } & Partial<VercelResponse> = {
    _status: 200, _body: null,
    setHeader: vi.fn() as VercelResponse['setHeader'],
    end: vi.fn() as VercelResponse['end'],
  };
  body.status = (code: number) => { status = code; body._status = code; return body as unknown as VercelResponse; };
  body.json = (data: unknown) => { body._body = data; body._status = status; return body as unknown as VercelResponse; };
  return body as typeof body & VercelResponse;
}
const req = (method = 'GET', q: Record<string, string> = {}) =>
  ({ method, headers: { cookie: 'womanie_session=fake' }, query: q }) as unknown as VercelRequest;

async function call(r = req()) {
  const res = mockRes();
  await handler(r, res);
  return res as ReturnType<typeof mockRes>;
}
const list = (res: ReturnType<typeof mockRes>) => (res._body as { appointments: Row[] }).appointments;

beforeEach(() => {
  vi.mocked(getAuthUser).mockResolvedValue(DOC_A);
  roles = [{ user_id: 'doc_a', role: 'doctor' }, { user_id: 'doc_b', role: 'doctor' }];
  appointments = [
    // Approved patient, upcoming.
    { id: 'ap1', doctor_id: 'doc_a', patient_id: 'p_ok', scheduled_at: '2026-12-30T09:00:00Z', duration: 30, consultation_type: 'video', status: 'scheduled', notes: 'old booking note' },
    // Pending patient: still listed ("waiting for her approval").
    { id: 'ap2', doctor_id: 'doc_a', patient_id: 'p_pending', scheduled_at: '2026-12-31T10:00:00Z', duration: 45, consultation_type: 'in_person', status: 'scheduled', notes: null },
    // Cancelled by the doctor.
    { id: 'ap3', doctor_id: 'doc_a', patient_id: 'p_ok', scheduled_at: '2026-12-20T09:00:00Z', duration: 30, consultation_type: 'video', status: 'cancelled', notes: 'Cancelled by doctor: I am ill' },
    // Cancelled by the patient, with an older note in front of her reason.
    { id: 'ap4', doctor_id: 'doc_a', patient_id: 'p_ok', scheduled_at: '2026-12-21T09:00:00Z', duration: 30, consultation_type: 'video', status: 'cancelled', notes: 'private older note\n\nCancelled by patient: train strike' },
    // Another doctor's visit.
    { id: 'bp1', doctor_id: 'doc_b', patient_id: 'p_other', scheduled_at: '2026-12-30T09:00:00Z', duration: 30, consultation_type: 'video', status: 'scheduled', notes: 'B only' },
  ];
  query.mockReset();
  query.mockImplementation(async (sql: string, params: unknown[]) => fakeDb(sql, params));
});

describe('/api/doctors/appointments', () => {
  it('401 without a session, 405 for anything but GET', async () => {
    vi.mocked(getAuthUser).mockResolvedValueOnce(null);
    expect((await call())._status).toBe(401);
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) expect((await call(req(m)))._status).toBe(405);
    expect(query).not.toHaveBeenCalled();
  });

  it('a doctor gets her own visits only, including ones with a pending patient', async () => {
    const res = await call();
    expect(res._status).toBe(200);
    expect(list(res).map(a => a.id).sort()).toEqual(['ap1', 'ap2', 'ap3', 'ap4']);
    expect(list(res).find(a => a.id === 'ap2')?.patient_id).toBe('p_pending');
  });

  it('the other doctor gets hers, not doctor A\'s', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(DOC_B);
    const res = await call();
    expect(list(res).map(a => a.id)).toEqual(['bp1']);
  });

  it('a made-up doctor id in the query string is ignored: the session id is bound', async () => {
    const res = await call(req('GET', { doctor_id: 'doc_b', id: 'bp1', patient_id: 'p_other' }));
    expect(list(res).map(a => a.id).sort()).toEqual(['ap1', 'ap2', 'ap3', 'ap4']);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(['doc_a']);
    expect(sql).toMatch(/WHERE a\.doctor_id = \$1/);
  });

  it('an account with no rows (made-up or new doctor) gets an empty list', async () => {
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'no_such_doctor', email: 'n@x', sessionId: 's' });
    roles.push({ user_id: 'no_such_doctor', role: 'doctor' });
    const res = await call();
    expect(res._status).toBe(200);
    expect(list(res)).toEqual([]);
  });

  it('a revoked doctor (role removed, rows kept) sees no visits', async () => {
    roles = roles.filter(r => r.user_id !== 'doc_a');
    const res = await call();
    expect(res._status).toBe(200);
    expect(list(res)).toEqual([]);
  });

  it('each row has exactly the listed keys: no payment, meeting link or other columns', async () => {
    expect([...APPOINTMENT_KEYS]).toEqual([
      'id', 'patient_id', 'scheduled_at', 'duration', 'consultation_type', 'status', 'notes',
    ]);
    const res = await call();
    for (const row of list(res)) expect(Object.keys(row).sort()).toEqual([...APPOINTMENT_KEYS].sort());
    const text = JSON.stringify(res._body);
    expect(text).not.toMatch(/pi_123|meet\.example|LEAKED|payment|meeting_url|created_at|updated_at|"doctor_id"/);
  });

  it('notes leave the server only on cancelled visits, cut to the cancel reason', async () => {
    const byId = Object.fromEntries(list(await call()).map(a => [a.id, a.notes]));
    expect(byId.ap1).toBeNull(); // open visit: the booking note stays on the server
    expect(byId.ap2).toBeNull();
    expect(byId.ap3).toBe('Cancelled by doctor: I am ill');
    expect(byId.ap4).toBe('Cancelled by patient: train strike');
    expect(JSON.stringify(byId)).not.toMatch(/private older note|old booking note/);
  });

  it('doctorVisibleNotes: a cancelled row without a reason has no notes', () => {
    expect(doctorVisibleNotes('cancelled', 'some older note')).toBeNull();
    expect(doctorVisibleNotes('cancelled', null)).toBeNull();
    expect(doctorVisibleNotes('completed', 'Cancelled by doctor: x')).toBeNull();
    expect(doctorVisibleNotes('cancelled', 'Cancelled by patient:   ')).toBeNull();
  });

  it('500 on a database error', async () => {
    query.mockRejectedValue(new Error('DB down'));
    expect((await call())._status).toBe(500);
  });
});
