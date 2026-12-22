import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './visit-questions';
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

describe('POST /api/me/visit-questions', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
  });

  it('is dispatched through the router (no new serverless function)', () => {
    expect(ROUTES['me/visit-questions']).toBeDefined();
  });

  it('401 without a session, 405 for other methods, 400 for a bad body', async () => {
    let res = mockRes();
    await handler(mockReq('GET'), res);
    expect(res._status).toBe(405);
    vi.mocked(getAuthUser).mockResolvedValue(null);
    res = mockRes();
    await handler(mockReq('POST', { appointmentId: 'v1', items: [] }), res);
    expect(res._status).toBe(401);
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    res = mockRes();
    await handler(mockReq('POST', { appointmentId: 'v1', items: 'nope' }), res);
    expect(res._status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it("only ever touches the session user's rows (a user_id in the body is ignored)", async () => {
    query.mockResolvedValueOnce([{ version: '7', questions: [] }]).mockResolvedValueOnce([{ updated: 1, moved: 0 }]);
    const res = mockRes();
    await handler(mockReq('POST', { appointmentId: 'v1', user_id: 'someone_else', items: [{ id: 'p', text: 'A question' }] }), res);
    expect(res._status).toBe(200);
    expect(res._body).toMatchObject({ added: 1, full: 0, created: false, list: [{ id: 'p', text: 'A question', asked: false }] });
    for (const [, params] of query.mock.calls) expect(params[0]).toBe('patient_1');
  });

  it('a list that keeps changing gives 409, never a silent overwrite', async () => {
    query.mockImplementation(async (sql: string) => (sql.startsWith('SELECT') ? [{ version: '1', questions: [] }] : [{ updated: 0, moved: 0 }]));
    const res = mockRes();
    await handler(mockReq('POST', { appointmentId: 'v1', items: [{ id: 'p', text: 'A' }] }), res);
    expect(res._status).toBe(409);
  });
});
