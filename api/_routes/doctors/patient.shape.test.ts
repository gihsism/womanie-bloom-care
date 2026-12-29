import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// QA 6b: the EXACT keys of every list /api/doctors/patient sends. The
// database is mocked to hand back rows full of columns the chart must
// never receive (her intercourse log, the Blob URL, other doctors' ids,
// the analyser's possible conditions...), as a SELECT * or a newly added
// column would; only the listed keys may reach the doctor's browser.

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler, { chartRawData, PATIENT_CHART_KEYS } from './patient';
import { getAuthUser } from '../../_lib/auth.js';

const DOCTOR = { id: 'doc_1', email: 'dr@test.com', sessionId: 'sess_dr1' };
const LEAK = {
  user_id: 'patient_1', patient_id: 'patient_1', doctor_id: 'other_doc', intercourse: true,
  file_path: 'https://blob.example/secret.pdf', uploaded_by_doctor_id: 'other_doc',
  payment_status: 'paid', updated_at_secret: 'x', email: 'p@x.ch', analysis_id: 'an_1',
};

const ROWS: Array<[RegExp, Record<string, unknown>]> = [
  [/FROM profiles/, { id: 'patient_1', full_name: 'A', life_stage: 'pregnancy', pregnancy_due_date: '2027-01-01', ivf_phase: null, date_of_birth: '1990-01-01', phone: '079' }],
  [/FROM daily_health_signals/, { id: 's1', signal_date: '2026-12-01', symptoms: ['cramps'], mood: ['calm'], discharge: null, notes: 'n', created_at: 'c' }],
  [/FROM health_documents/, { id: 'd1', file_name: 'f.pdf', has_file: true, mime_type: 'application/pdf', ai_suggested_name: 'n', ai_summary: 's', ai_suggested_category: 'lab', uploaded_at: 'u', document_type: 'Lab', sent_by_me: false, sent_note: null, notes: 'her own note', file_size: 1 }],
  [/FROM current_extracted_data/, {
    id: 'm1', document_id: 'd1', title: 'TSH', value: '1.2', unit: 'mU/l', reference_range: '0.3-4', status: 'normal',
    data_type: 'lab_result', date_recorded: '2026-11-01', notes: null, is_current: true,
    raw_data: { panel: 'Thyroid', possible_conditions: ['Hashimoto'], priority: 'high', is_repeat_test: true, raw_title: 'TSH basal', raw_unit: 'mU/L', number_style: 'point' },
  }],
  [/FROM doctor_notes/, { id: 'n1', title: 't', content: 'c', note_type: 'observation', created_at: 'c', is_visible_to_patient: true, updated_at: 'u' }],
  [/FROM period_tracking/, { period_start_date: '2026-11-01', cycle_length: 28, period_end_date: '2026-11-05', flow_intensity: 'heavy', notes: 'private' }],
  [/FROM visit_questions/, { appointment_id: 'a1', questions: [{ text: 'q' }], updated_at: 'u', scheduled_at: 's', id: 'vq1' }],
  [/FROM medications/, { id: 'med1', name: 'Iron', dose: '1', times_per_day: 1, started_on: '2026-01-01', reminder_times: ['08:00'], stopped_on: null }],
  [/FROM birth_plans/, { plan: { pain: 'x' }, updated_at: 'u', shared_with_doctor: true }],
  // Last: "FROM appointments" also appears inside the visit_questions JOIN.
  [/FROM appointments/, { id: 'a1', scheduled_at: 's', status: 'scheduled', consultation_type: 'video', notes: null, duration: 30, created_at: 'c' }],
];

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
const req = { method: 'GET', headers: {}, query: { id: 'patient_1' } } as unknown as VercelRequest;
const sortedKeys = (o: unknown) => Object.keys(o as object).sort();

describe('doctors/patient exact response shape', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(DOCTOR);
    query.mockReset();
    query.mockImplementation(async (sql: string) => {
      if (/doctor_patient_connections/.test(sql)) return [{ id: 'conn_1' }];
      if (/chart_access_log/.test(sql)) return [];
      const hit = ROWS.find(([re]) => re.test(sql));
      return hit ? [{ ...LEAK, ...hit[1] }] : [];
    });
  });

  it('sends exactly the listed top-level sections', async () => {
    const res = mockRes();
    await handler(req, res);
    expect(res._status).toBe(200);
    expect(sortedKeys(res._body)).toEqual([
      'appointments', 'birthPlan', 'documents', 'healthSignals', 'medicalData', 'medicines',
      'notes', 'periodRecords', 'profile', 'visitQuestions',
    ]);
  });

  const EXPECTED: Record<string, string[]> = {
    healthSignals: ['id', 'signal_date', 'symptoms', 'mood', 'discharge', 'notes'],
    documents: ['id', 'file_name', 'has_file', 'mime_type', 'ai_suggested_name', 'ai_summary', 'ai_suggested_category', 'uploaded_at', 'document_type', 'sent_by_me', 'sent_note'],
    medicalData: ['id', 'document_id', 'title', 'value', 'unit', 'reference_range', 'status', 'data_type', 'date_recorded', 'notes', 'raw_data'],
    notes: ['id', 'title', 'content', 'note_type', 'created_at', 'is_visible_to_patient'],
    appointments: ['id', 'scheduled_at', 'status', 'consultation_type', 'notes', 'duration'],
    periodRecords: ['period_start_date', 'cycle_length'],
    visitQuestions: ['appointment_id', 'questions', 'updated_at', 'scheduled_at'],
    medicines: ['id', 'name', 'dose', 'times_per_day', 'started_on'],
  };

  for (const [section, keys] of Object.entries(EXPECTED)) {
    it(`${section}: exactly ${keys.length} keys, nothing else`, async () => {
      const res = mockRes();
      await handler(req, res);
      const list = (res._body as Record<string, unknown[]>)[section];
      expect(list).toHaveLength(1);
      for (const row of list) expect(sortedKeys(row)).toEqual([...keys].sort());
    });
  }

  it('profile and birth plan: exact keys', async () => {
    const res = mockRes();
    await handler(req, res);
    const b = res._body as Record<string, unknown>;
    expect(sortedKeys(b.profile)).toEqual(['full_name', 'id', 'ivf_phase', 'life_stage', 'pregnancy_due_date']);
    expect(sortedKeys(b.birthPlan)).toEqual(['plan', 'updated_at']);
  });

  it('a result carries only its panel from raw_data (no possible conditions, priority, raw title)', async () => {
    const res = mockRes();
    await handler(req, res);
    const [row] = (res._body as { medicalData: Array<Record<string, unknown>> }).medicalData;
    expect(row.raw_data).toEqual({ panel: 'Thyroid' });
    expect(JSON.stringify(res._body)).not.toMatch(/Hashimoto|possible_conditions|TSH basal|number_style/);
  });

  it('nothing from the leak columns reaches the response', async () => {
    const res = mockRes();
    await handler(req, res);
    const text = JSON.stringify(res._body);
    for (const k of Object.keys(LEAK)) expect(text).not.toContain(`"${k}"`);
    expect(text).not.toContain('blob.example');
    expect(text).not.toContain('other_doc');
  });

  it('the key lists match the exported PATIENT_CHART_KEYS (one source for route and test)', () => {
    for (const [section, keys] of Object.entries(EXPECTED)) {
      expect([...PATIENT_CHART_KEYS[section as keyof typeof PATIENT_CHART_KEYS]]).toEqual(keys);
    }
  });

  it('no chart query is a SELECT *', async () => {
    const res = mockRes();
    await handler(req, res);
    for (const [sql] of query.mock.calls as Array<[string]>) expect(sql).not.toMatch(/SELECT\s+\*/i);
  });

  it('no profile / birth plan row means null, not an object of nulls', async () => {
    query.mockImplementation(async (sql: string) => (/doctor_patient_connections/.test(sql) ? [{ id: 'conn_1' }] : []));
    const res = mockRes();
    await handler(req, res);
    const b = res._body as Record<string, unknown>;
    expect(b.profile).toBeNull();
    expect(b.birthPlan).toBeNull();
  });
});

describe('chartRawData', () => {
  it('keeps the panel only', () => {
    expect(chartRawData({ panel: 'Iron', possible_conditions: ['x'] })).toEqual({ panel: 'Iron' });
  });
  it('no panel -> panel null (the chart files it under Other, as before)', () => {
    expect(chartRawData({ priority: 'high' })).toEqual({ panel: null });
    expect(chartRawData({ panel: 7 })).toEqual({ panel: null });
  });
  it('null, arrays and JSON text become null (the chart already read those as no panel)', () => {
    expect(chartRawData(null)).toBeNull();
    expect(chartRawData([1])).toBeNull();
    expect(chartRawData('{"panel":"Iron","possible_conditions":["x"]}')).toBeNull();
  });
});
