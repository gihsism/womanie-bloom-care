import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// POST /api/me/day-log, /api/me/app-data and /api/me/plan (QA 2026-12-22 lost updates).
const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import dayLog from './day-log';
import appData from './app-data';
import plan from './plan';
import { getAuthUser } from '../../_lib/auth.js';
import { ROUTES } from '../../router';

const USER = { id: 'patient_1', email: 'patient@test.com', sessionId: 'sess_1' };

function mockRes() {
  const res: Record<string, unknown> & { _status: number; _body: unknown } = { _status: 200, _body: null };
  res.setHeader = vi.fn();
  res.end = vi.fn();
  res.status = (c: number) => { res._status = c; return res; };
  res.json = (b: unknown) => { res._body = b; return res; };
  return res as typeof res & VercelResponse;
}
const mockReq = (method: string, body?: unknown) =>
  ({ method, headers: { cookie: 'womanie_session=fake' }, query: {}, body }) as unknown as VercelRequest;

beforeEach(() => {
  vi.mocked(getAuthUser).mockResolvedValue(USER);
  query.mockReset();
});

describe.each([
  ['me/day-log', dayLog, { day: '2026-12-22', base: null, next: { mood: ['sad'] } }, { day: 'nope', next: {} }],
  ['me/app-data', appData, { key: 'bp_log', value: [1] }, { key: 'bp_log' }],
  ['me/plan', plan, { table: 'ivf_plans', value: { v: 1, stimStart: '2026-12-10' } }, { table: 'profiles', value: {} }],
] as const)('POST /api/%s', (route, handler, good, bad) => {
  it('is dispatched through the router (no new serverless function)', () => {
    expect(ROUTES[route]).toBe(handler);
  });

  it('401 without a session, 405 for other methods, 400 for a bad body', async () => {
    let res = mockRes();
    await handler(mockReq('GET'), res);
    expect(res._status).toBe(405);
    vi.mocked(getAuthUser).mockResolvedValue(null);
    res = mockRes();
    await handler(mockReq('POST', good), res);
    expect(res._status).toBe(401);
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    res = mockRes();
    await handler(mockReq('POST', bad), res);
    expect(res._status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it("only touches the session user's row (a user_id in the body is ignored)", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'new' }]);
    const res = mockRes();
    await handler(mockReq('POST', { ...good, user_id: 'someone_else' }), res);
    expect(res._status).toBe(200);
    for (const [, params] of query.mock.calls) expect(params[0]).toBe('patient_1');
  });

  it('a row that keeps changing gives 409, never a silent overwrite', async () => {
    query.mockImplementation(async (sql: string) => (sql.trim().startsWith('SELECT')
      ? [{ version: '1', value: [0], mood: ['happy'], symptoms: null, discharge: null, notes: null, intercourse: [] }]
      : []));
    const res = mockRes();
    await handler(mockReq('POST', good), res);
    expect(res._status).toBe(409);
  });
});
