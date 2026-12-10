import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler, { reasonCode } from './analysis-status';
import { getAuthUser } from '../../_lib/auth.js';

const SESSION_USER = { id: 'user_1', email: 'u@test.com', sessionId: 'sess_1' };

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

const req = (method = 'POST') =>
  ({ method, headers: { cookie: 'womanie_session=x' }, body: {} }) as unknown as VercelRequest;

describe('api/_routes/docs/analysis-status', () => {
  beforeEach(() => {
    process.env.DATABASE_URL = 'postgres://test';
    vi.mocked(getAuthUser).mockResolvedValue(SESSION_USER);
    query.mockReset();
  });

  it('401 without a session, before any query', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it('405 for GET', async () => {
    const res = mockRes();
    await handler(req('GET'), res);
    expect(res._status).toBe(405);
  });

  it('asks only for her own documents that are still without an analysis', async () => {
    query.mockResolvedValue([]);
    await handler(req(), mockRes());
    const [text, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual([SESSION_USER.id]);
    expect(text).toMatch(/j\.user_id = \$1/);
    expect(text).toMatch(/h\.user_id = \$1/);
    expect(text).toMatch(/h\.ai_summary IS NULL/);
    expect(text).toMatch(/j\.last_error IS NOT NULL/);
  });

  it('returns reason codes only; any other stored text becomes "error"', async () => {
    query.mockResolvedValue([
      { document_id: 'd1', last_error: 'unreadable' },
      { document_id: 'd2', last_error: 'busy' },
      { document_id: 'd3', last_error: 'Max retry attempts reached' },
      { document_id: 'd4', last_error: 'limit' },
    ]);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(200);
    expect(res._body).toEqual({
      failures: [
        { documentId: 'd1', reason: 'unreadable' },
        { documentId: 'd2', reason: 'busy' },
        { documentId: 'd3', reason: 'error' },
        { documentId: 'd4', reason: 'limit' },
      ],
    });
    expect(JSON.stringify(res._body)).not.toMatch(/Max retry/);
  });

  it('a database error is a plain 500 with no detail', async () => {
    query.mockRejectedValue(new Error('relation "pending_jobs" does not exist'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    expect(res._body).toEqual({ error: 'Internal error' });
  });

  it('reasonCode never passes through unknown text', () => {
    expect(reasonCode('error')).toBe('error');
    expect(reasonCode('TypeError: x is undefined')).toBe('error');
    expect(reasonCode(null)).toBe('error');
  });
});
