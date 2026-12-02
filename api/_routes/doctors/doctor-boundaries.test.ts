import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// What a connected doctor must NOT reach, checked at the API (the UI hiding
// it is not enough): the patient's AI chats, her chat feedback, her
// settings/consents/push devices and app-only data, her account rows. Even
// with an APPROVED connection, the doctor's only window on the patient is
// the consent-gated /api/doctors/* routes, and those read a fixed list of
// tables.

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import patientHandler from './patient';
import dbHandler from '../db';
import chatMessages from '../chat/messages';
import { getAuthUser } from '../../_lib/auth.js';

const DOCTOR = { id: 'doc_1', email: 'dr@test.com', sessionId: 'sess_dr1' };
const PATIENT_ID = 'patient_1';

// Tables that hold the patient's private, non-clinical data.
const PRIVATE_TABLES = [
  'chat_messages', 'chat_feedback', 'consent_log', 'push_subscriptions',
  'auth_users', 'auth_sessions', 'password_reset_tokens', 'user_app_data',
  'patient_access_codes', 'ivf_plans', 'llm_cache', 'pending_jobs',
];

function mockRes() {
  let status = 200;
  const body: { _status: number; _body: unknown } & Partial<VercelResponse> = {
    _status: 200,
    _body: null,
    setHeader: vi.fn() as VercelResponse['setHeader'],
    end: vi.fn() as VercelResponse['end'],
  };
  body.status = (code: number) => { status = code; body._status = code; return body as unknown as VercelResponse; };
  body.json = (data: unknown) => { body._body = data; body._status = status; return body as unknown as VercelResponse; };
  return body as typeof body & VercelResponse;
}

const sqlTexts = () => query.mock.calls.map(c => String(c[0]));

beforeEach(() => {
  vi.mocked(getAuthUser).mockResolvedValue(DOCTOR);
  query.mockReset();
});

describe('doctor chart (/api/doctors/patient) with an approved connection', () => {
  beforeEach(() => {
    query.mockResolvedValueOnce([{ id: 'conn_1' }]); // consent gate
    query.mockResolvedValue([]);
  });

  async function load() {
    const res = mockRes();
    await patientHandler({ method: 'GET', headers: {}, query: { id: PATIENT_ID } } as unknown as VercelRequest, res);
    return res;
  }

  it('never queries her chats, settings, devices or account tables', async () => {
    const res = await load();
    expect(res._status).toBe(200);
    for (const text of sqlTexts()) {
      for (const t of PRIVATE_TABLES) {
        expect(text, `chart query touches ${t}`).not.toMatch(new RegExp(`\\b${t}\\b`));
      }
    }
  });

  it('answers with the clinical sections only', async () => {
    const res = await load();
    expect(Object.keys(res._body as object).sort()).toEqual([
      'appointments', 'birthPlan', 'documents', 'healthSignals', 'medicalData',
      'medicines', 'notes', 'periodRecords', 'profile', 'visitQuestions',
    ]);
  });

  it("reads her profile by a fixed column list (no settings or account fields)", async () => {
    await load();
    const profileSql = sqlTexts().find(t => /FROM profiles/.test(t)) ?? '';
    expect(profileSql).not.toMatch(/SELECT \*/);
    expect(profileSql).toMatch(/SELECT id, full_name, life_stage, pregnancy_due_date, ivf_phase FROM profiles/);
  });
});

describe('generic /api/db as a doctor', () => {
  beforeEach(() => query.mockResolvedValue([]));

  async function call(body: unknown) {
    const res = mockRes();
    await dbHandler({ method: 'POST', headers: {}, body } as unknown as VercelRequest, res);
    return res;
  }

  it.each(['chat_messages', 'chat_feedback', 'consent_log', 'push_subscriptions', 'auth_users', 'chart_access_log'])(
    '%s is not reachable at all',
    async (table) => {
      const res = await call({ table, operation: 'select', filters: [['user_id', 'eq', PATIENT_ID]] });
      expect(res._status).toBe(403);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it.each(['user_app_data', 'profiles', 'daily_health_signals', 'health_documents', 'visit_questions', 'ivf_plans'])(
    "%s filtered to the patient's id is refused before any query",
    async (table) => {
      const col = table === 'profiles' ? 'id' : 'user_id';
      const res = await call({ table, operation: 'select', filters: [[col, 'eq', PATIENT_ID]] });
      expect(res._status).toBe(403);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it("a profiles read without a filter returns the doctor's own row only", async () => {
    await call({ table: 'profiles', operation: 'select' });
    const [text, params] = query.mock.calls[0];
    expect(String(text)).toMatch(/WHERE id = \$1/);
    expect(params).toEqual([DOCTOR.id]);
  });

  it('cannot change a patient-side row (her settings) even by row id', async () => {
    await call({ table: 'user_app_data', operation: 'update', updateData: { value: {} }, filters: [['id', 'eq', 'row_of_patient']] });
    const [text, params] = query.mock.calls[0];
    expect(String(text)).toMatch(/user_id = \$\d/);
    expect(params).toContain(DOCTOR.id);
    expect(params).not.toContain(PATIENT_ID);
  });
});

describe('chat history (/api/chat/messages) as a doctor', () => {
  it("ignores any patient id in the request and reads only the caller's own chats", async () => {
    query.mockResolvedValue([]);
    const res = mockRes();
    await chatMessages({
      method: 'GET', headers: {},
      query: { userId: PATIENT_ID, user_id: PATIENT_ID, patientId: PATIENT_ID },
    } as unknown as VercelRequest, res);
    expect(query).toHaveBeenCalled();
    for (const [text, params] of query.mock.calls) {
      if (/chat_messages/.test(String(text))) {
        expect(params[0]).toBe(DOCTOR.id);
        expect(params).not.toContain(PATIENT_ID);
      }
    }
  });
});
