import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// The hidden test doctor (doctor_profiles.is_test_only, migration 031):
// listed and shown only to test accounts (emails ending @womanie.test), so
// booking can be tested on the live site. A normal patient never sees her.

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import listHandler from './list';
import profileHandler from './profile';
import { getAuthUser } from '../../_lib/auth.js';
import {
  NOT_TEST_ONLY_DOCTOR_SQL, isTestAccountEmail, isTestOnlyDoctor, publicDoctor, visibleDoctorSql,
} from '../../_lib/doctor-public.js';

function mockRes() {
  const r = { _status: 200, _body: null as unknown, setHeader: vi.fn(), end: vi.fn() } as Record<string, unknown>;
  r.status = (c: number) => { r._status = c; return r; };
  r.json = (b: unknown) => { r._body = b; return r; };
  return r as typeof r & VercelResponse & { _status: number; _body: Record<string, unknown> };
}
const req = (q: Record<string, string> = {}) => ({ method: 'GET', headers: {}, query: q }) as unknown as VercelRequest;

const PATIENT = { id: 'p1', email: 'anna@example.ch', sessionId: 's1' };
const TESTER = { id: 't1', email: 'ux-review@womanie.test', sessionId: 's2' };

// A tiny stand-in for Postgres: applies the test-only filter the way the
// SQL does (only when the query carries it), so the tests check what a
// patient would actually receive from the directory.
const ROWS = [
  { user_id: 'doc_real', full_name: 'Dr. Real', is_verified: true, is_test_only: false },
  { user_id: 'doc_test', full_name: 'Test Doctor (Womanie QA)', is_verified: true, is_test_only: true },
];
function fakeDb() {
  query.mockImplementation(async (text: string) => {
    if (/FROM doctor_profiles/.test(text)) {
      return text.includes(NOT_TEST_ONLY_DOCTOR_SQL) ? ROWS.filter(r => !r.is_test_only) : ROWS;
    }
    if (/FROM consultation_settings/.test(text)) {
      return ROWS.map(r => ({ doctor_id: r.user_id, consultation_price: 0, consultation_duration: 30, is_available: true, currency: 'CHF', video_enabled: true }));
    }
    return [];
  });
}

const listedIds = async (user: unknown) => {
  vi.mocked(getAuthUser).mockResolvedValue(user as never);
  const res = mockRes();
  await listHandler(req(), res);
  expect(res._status).toBe(200);
  return (res._body.doctors as Array<{ user_id: string }>).map(d => d.user_id);
};

beforeEach(() => {
  query.mockReset();
  fakeDb();
});

describe('who is a test account', () => {
  it('only emails ending @womanie.test, any case', () => {
    expect(isTestAccountEmail('ux-review@womanie.test')).toBe(true);
    expect(isTestAccountEmail(' QA@Womanie.TEST ')).toBe(true);
    expect(isTestAccountEmail('anna@example.ch')).toBe(false);
    expect(isTestAccountEmail('someone@womanie.test.evil.com')).toBe(false);
    expect(isTestAccountEmail('someone@notwomanie.test')).toBe(false);
    expect(isTestAccountEmail('someone@womanie.info')).toBe(false);
    expect(isTestAccountEmail(undefined)).toBe(false);
    expect(isTestAccountEmail(null)).toBe(false);
  });
  it('the patient filter adds the test-only clause for everyone but test accounts', () => {
    expect(visibleDoctorSql('anna@example.ch')).toContain(NOT_TEST_ONLY_DOCTOR_SQL);
    expect(visibleDoctorSql(undefined)).toContain(NOT_TEST_ONLY_DOCTOR_SQL);
    expect(visibleDoctorSql('ux-review@womanie.test')).not.toContain(NOT_TEST_ONLY_DOCTOR_SQL);
    // Both still require an approved doctor.
    expect(visibleDoctorSql('ux-review@womanie.test')).toContain('is_verified = true');
    // Read through to_jsonb, so the directory works before migration 031.
    expect(NOT_TEST_ONLY_DOCTOR_SQL).toContain("to_jsonb(dp) ->> 'is_test_only'");
  });
  it('the flag is read defensively and never sent to the app', () => {
    expect(isTestOnlyDoctor({ is_test_only: true })).toBe(true);
    expect(isTestOnlyDoctor({ is_test_only: 'true' })).toBe(true);
    expect(isTestOnlyDoctor({ is_test_only: null })).toBe(false);
    expect(isTestOnlyDoctor({})).toBe(false);
    expect(JSON.stringify(publicDoctor(ROWS[1]))).not.toContain('is_test_only');
  });
});

describe('Find a doctor directory (/api/doctors/list)', () => {
  it('a normal patient never sees the test doctor', async () => {
    expect(await listedIds(PATIENT)).toEqual(['doc_real']);
  });
  it('a session without an email is treated as a normal patient', async () => {
    expect(await listedIds({ id: 'p2', sessionId: 's3' })).toEqual(['doc_real']);
  });
  it('a @womanie.test account sees her next to the real doctors', async () => {
    expect(await listedIds(TESTER)).toEqual(['doc_real', 'doc_test']);
  });
});

describe('doctor profile page (/api/doctors/profile)', () => {
  it('for a normal patient the query carries the test-only filter (her profile is a 404)', async () => {
    query.mockReset();
    query.mockResolvedValue([]);
    vi.mocked(getAuthUser).mockResolvedValue(PATIENT as never);
    const res = mockRes();
    await profileHandler(req({ doctor_id: 'doc_test' }), res);
    expect(res._status).toBe(404);
    expect(query.mock.calls[0][0]).toContain(NOT_TEST_ONLY_DOCTOR_SQL);
  });
  it('for a test account the query does not filter her out', async () => {
    query.mockReset();
    query.mockResolvedValue([]);
    vi.mocked(getAuthUser).mockResolvedValue(TESTER as never);
    const res = mockRes();
    await profileHandler(req({ doctor_id: 'doc_test' }), res);
    expect(query.mock.calls[0][0]).not.toContain(NOT_TEST_ONLY_DOCTOR_SQL);
  });
});
