import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// QA 6b: exact response keys of every other doctor-facing route
// (/api/doctors/patient has its own file, patient.shape.test.ts). The
// mocked database returns each row padded with columns that must never
// reach the doctor's browser, as a SELECT * or a new column would; the
// response must carry exactly the listed keys.

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import trends from './patient-trends';
import day from './day';
import connections, { CONNECTION_KEYS } from './connections';
import availability from './availability';
import { getAuthUser } from '../../_lib/auth.js';

const DOCTOR = { id: 'doc_1', email: 'dr@test.com', sessionId: 'sess_dr1' };
const LEAK = {
  intercourse: true, file_path: 'https://blob.example/x.pdf', email: 'p@x.ch', phone: '079',
  payment_status: 'paid', raw_data: { possible_conditions: ['PCOS'] }, secret_col: 'LEAKED',
};
const pad = (rows: Array<Record<string, unknown>>) => rows.map(r => ({ ...LEAK, ...r }));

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
const get = (q: Record<string, string>) => ({ method: 'GET', headers: {}, query: q }) as unknown as VercelRequest;
const keys = (o: unknown) => Object.keys(o as object).sort();
function noLeak(body: unknown) {
  const text = JSON.stringify(body);
  for (const k of Object.keys(LEAK)) expect(text).not.toContain(`"${k}"`);
  expect(text).not.toMatch(/LEAKED|blob\.example|PCOS/);
}

beforeEach(() => {
  vi.mocked(getAuthUser).mockResolvedValue(DOCTOR);
  query.mockReset();
});

describe('/api/doctors/patient-trends exact shape', () => {
  beforeEach(() => {
    query.mockImplementation(async (sql: string) => {
      if (/doctor_patient_connections/.test(sql)) return [{ id: 'conn_1' }];
      if (/chart_access_log/.test(sql)) return [];
      if (/FROM period_tracking/.test(sql)) return pad([{ period_start_date: '2026-10-01', period_end_date: '2026-10-05', cycle_length: 28, notes: 'private' }]);
      if (/FROM daily_health_signals/.test(sql)) return pad([{ signal_date: '2026-11-01', symptoms: ['cramps'], notes: 'BBT: 36.6°C and something private', mood: ['sad'] }]);
      if (/FROM user_app_data/.test(sql)) return pad([
        { key: 'preg_weight_log', value: [{ date: '2026-11-01', kg: 70, note: 'private' }] },
        { key: 'bp_log', value: [{ date: '2026-11-01', systolic: 120, diastolic: 80, note: 'private' }] },
      ]);
      return [];
    });
  });

  it('sends exactly periods, signals, weights and bloodPressure, each with exact keys', async () => {
    const res = mockRes();
    await trends(get({ id: 'patient_1' }), res);
    expect(res._status).toBe(200);
    const b = res._body as Record<string, unknown[]>;
    expect(keys(b)).toEqual(['bloodPressure', 'periods', 'signals', 'weights']);
    expect(keys(b.periods[0])).toEqual(['end', 'start']);
    expect(keys(b.signals[0])).toEqual(['bbt', 'date', 'symptoms']);
    expect(keys(b.weights[0])).toEqual(['date', 'kg']);
    expect(keys(b.bloodPressure[0])).toEqual(['date', 'diastolic', 'systolic']);
    noLeak(b);
    // The daily note itself never leaves the server, only the parsed temperature.
    expect(JSON.stringify(b)).not.toMatch(/private/);
  });

  it('no trends query is a SELECT *', async () => {
    await trends(get({ id: 'patient_1' }), mockRes());
    for (const [sql] of query.mock.calls as Array<[string]>) expect(sql).not.toMatch(/SELECT\s+\*/i);
  });
});

describe('/api/doctors/day exact shape', () => {
  beforeEach(() => {
    query.mockImplementation(async (sql: string) => {
      if (/FROM appointments a\b/.test(sql) && /AS approved/.test(sql)) return pad([
        { id: 'a1', patient_id: 'p_ok', scheduled_at: '2026-11-26T09:00:00Z', status: 'scheduled', consultation_type: 'video', duration: 30, approved: true, notes: 'private' },
        { id: 'a2', patient_id: 'p_pending', scheduled_at: '2026-11-26T10:00:00Z', status: 'scheduled', consultation_type: null, duration: 30, approved: false, notes: 'private' },
      ]);
      if (/chart_access_log/.test(sql)) return [];
      if (/FROM profiles/.test(sql)) return pad([{ id: 'p_ok', life_stage: 'pregnancy', pregnancy_due_date: '2027-03-01', ivf_phase: null, full_name: 'Private Name' }]);
      if (/WITH last_visit/.test(sql)) return pad([{ patient_id: 'p_ok', last_visit_at: '2026-10-01T09:00:00Z', new_docs: '2' }]);
      if (/FROM current_extracted_data/.test(sql)) return pad([{ user_id: 'p_ok', title: 'Ferritin', data_type: 'lab_result', date_recorded: '2026-11-10', status: 'low', uploaded_at: '2026-11-11T08:00:00Z', value: '5' }]);
      if (/daily_health_signals/.test(sql)) return pad([{ user_id: 'p_ok', signal_date: '2026-11-25', mood: ['sad'], notes: 'private' }]);
      if (/visit_questions/.test(sql)) return pad([{ user_id: 'p_ok', appointment_id: 'a1', questions: [{ text: 'private question' }] }]);
      return [];
    });
  });

  it('a pending patient\'s visit carries exactly the 7 visit keys; an approved one adds exactly the 8 counts', async () => {
    const res = mockRes();
    await day(get({ from: '2026-11-26T00:00:00.000Z', to: '2026-11-28T00:00:00.000Z' }), res);
    expect(res._status).toBe(200);
    const b = res._body as { visits: Array<Record<string, unknown>> };
    expect(keys(b)).toEqual(['visits']);
    const base = ['appointment_id', 'approved', 'consultation_type', 'duration', 'patient_id', 'scheduled_at', 'status'];
    const pending = b.visits.find(v => v.patient_id === 'p_pending')!;
    const ok = b.visits.find(v => v.patient_id === 'p_ok')!;
    expect(keys(pending)).toEqual(base);
    expect(keys(ok)).toEqual([...base, 'ivf_phase', 'last_visit_at', 'life_stage', 'low_mood_streak',
      'new_abnormal', 'new_docs', 'open_questions', 'pregnancy_due_date'].sort());
    noLeak(b);
    expect(JSON.stringify(b)).not.toMatch(/private|Private Name|Ferritin/);
  });
});

describe('/api/doctors/connections exact shape', () => {
  it('each connection row has exactly the listed keys', async () => {
    query.mockResolvedValue(pad([{
      id: 'c1', patient_id: 'p1', doctor_id: 'doc_1', status: 'approved', connection_type: 'code',
      created_at: '2026-11-01', patient_full_name: 'A', patient_life_stage: 'pregnancy',
      last_upload_at: '2026-11-02', recent_doc_count: '1',
    }]));
    const res = mockRes();
    await connections(get({}), res);
    expect(res._status).toBe(200);
    const b = res._body as { connections: Array<Record<string, unknown>> };
    expect(keys(b)).toEqual(['connections']);
    expect(keys(b.connections[0])).toEqual([
      'connection_type', 'created_at', 'doctor_id', 'id', 'last_upload_at', 'patient_full_name',
      'patient_id', 'patient_life_stage', 'recent_doc_count', 'status',
    ]);
    expect([...CONNECTION_KEYS].sort()).toEqual(keys(b.connections[0]));
    noLeak(b);
  });
});

describe('/api/doctors/availability exact shape', () => {
  it('busy slots carry only the time and length, never whose visit it is', async () => {
    query.mockResolvedValue(pad([{ scheduled_at: '2099-01-06T09:00:00Z', duration: 30, patient_id: 'p1', id: 'a1' }]));
    const res = mockRes();
    await availability(get({ doctor_id: 'doc_1', date: '2099-01-06' }), res);
    expect(res._status).toBe(200);
    const b = res._body as { busy: Array<Record<string, unknown>> };
    expect(keys(b)).toEqual(['busy']);
    expect(keys(b.busy[0])).toEqual(['duration', 'scheduled_at']);
    noLeak(b);
    expect(JSON.stringify(b)).not.toMatch(/p1|a1/);
  });
});
