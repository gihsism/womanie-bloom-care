import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
const transaction = vi.fn(async () => []);
vi.mock('@neondatabase/serverless', () => ({
  neon: () => {
    const sql = (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values });
    sql.query = query;
    sql.transaction = transaction;
    return sql;
  },
}));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './schedule';
import { getAuthUser } from '../../_lib/auth.js';
import { ROUTES } from '../../router';

function mockRes() {
  const res = {
    _status: 200,
    _body: null as unknown,
    setHeader: vi.fn(),
    end: vi.fn(),
    status(code: number) { res._status = code; return res; },
    json(data: unknown) { res._body = data; return res; },
  };
  return res;
}

const body = { days: [{ day_of_week: 1, start_time: '09:00', end_time: '17:00' }] };
const req = { method: 'POST', headers: {}, body } as unknown as VercelRequest;

it('is registered on the router (no new top-level function)', () => {
  expect(ROUTES['doctors/schedule']).toBe(handler);
});

describe('POST /api/doctors/schedule', () => {
  beforeEach(() => {
    process.env.DATABASE_URL = 'postgres://test';
    vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1', email: 'a@b.c', sessionId: 's' });
    query.mockReset();
    transaction.mockClear();
  });

  // CORS preflight must never trigger an auth check; a 401 here would block
  // the browser from sending the real POST entirely.
  it('200 for OPTIONS without calling getAuthUser', async () => {
    vi.mocked(getAuthUser).mockClear();
    const res = mockRes();
    await handler({ method: 'OPTIONS', headers: {}, body: {} } as unknown as VercelRequest, res as unknown as VercelResponse);
    expect(res._status).toBe(200);
    expect(vi.mocked(getAuthUser)).not.toHaveBeenCalled();
  });

  it('returns 401 when the session is invalid, with no DB calls', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await handler(req, res as unknown as VercelResponse);
    expect(res._status).toBe(401);
    expect(query).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('returns 405 for non-POST methods without calling getAuthUser', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
      vi.mocked(getAuthUser).mockClear();
      const res = mockRes();
      await handler({ method, headers: {}, body: {} } as unknown as VercelRequest, res as unknown as VercelResponse);
      expect(res._status).toBe(405);
      expect(vi.mocked(getAuthUser)).not.toHaveBeenCalled();
    }
    expect(query).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  // Input gate fires BEFORE the role check: a bad row can't reach the DB.
  it('returns 400 for invalid day input before any database query', async () => {
    const res = mockRes();
    await handler(
      { method: 'POST', headers: {}, body: { days: [{ day_of_week: 9, start_time: '09:00', end_time: '17:00' }] } } as unknown as VercelRequest,
      res as unknown as VercelResponse,
    );
    expect(res._status).toBe(400);
    expect(query).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('refuses a patient account (no doctor role) and writes nothing', async () => {
    query.mockResolvedValue([]);
    const res = mockRes();
    await handler(req, res as unknown as VercelResponse);
    expect(res._status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
    expect(query.mock.calls[0][0]).toMatch(/FROM user_roles WHERE user_id = \$1 AND role = 'doctor'/);
    expect(query.mock.calls[0][1]).toEqual(['u1']);
  });

  it('lets an approved doctor replace their schedule', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);
    const res = mockRes();
    await handler(req, res as unknown as VercelResponse);
    expect(res._status).toBe(200);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  // Ownership invariant: doctor_id in the DELETE and every INSERT must come
  // from the session user (user.id), never from the request body. A refactor
  // that accepted a body-supplied doctor_id would let any authenticated user
  // wipe and overwrite another doctor's schedule.
  it('DELETE and INSERT bind the session user id as doctor_id, never a client-supplied value', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);
    const res = mockRes();
    await handler(req, res as unknown as VercelResponse);
    expect(res._status).toBe(200);
    expect(transaction).toHaveBeenCalledOnce();
    const [statements] = (transaction.mock.calls[0] as unknown) as [Array<{ strings: string[]; values: unknown[] }>];
    // First statement is the DELETE: its sole parameter is the session user id.
    expect(statements[0].values[0]).toBe('u1');
    // Remaining statements are INSERTs: first parameter (doctor_id) is also the session user id.
    for (const stmt of statements.slice(1)) {
      expect(stmt.values[0]).toBe('u1');
    }
  });

  // Atomicity guard: the original handler ran DELETE + INSERT as two separate
  // /api/db calls; a failed INSERT left the doctor with zero schedule rows and
  // zero bookable slots until they manually re-saved. The transaction ensures
  // the schedule is either fully replaced or left unchanged.
  it('runs DELETE + all INSERTs inside a single transaction (atomicity guard)', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);
    const res = mockRes();
    await handler(req, res as unknown as VercelResponse);
    expect(res._status).toBe(200);
    expect(transaction).toHaveBeenCalledOnce();
    // 1 DELETE + 1 INSERT for the one day in body.days
    const [statements] = (transaction.mock.calls[0] as unknown) as [unknown[]];
    expect(statements).toHaveLength(2);
  });
});
