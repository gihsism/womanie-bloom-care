import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './predict-ovulation';
import { getAuthUser } from '../_lib/auth.js';
import { ROUTES } from '../router';

function mockRes() {
  let status = 200;
  const r: { _status: number; _body: unknown } & Partial<VercelResponse> = {
    _status: 200, _body: null,
    setHeader: vi.fn() as VercelResponse['setHeader'],
    end: vi.fn() as VercelResponse['end'],
  };
  r.status = (code: number) => { status = code; r._status = code; return r as unknown as VercelResponse; };
  r.json = (data: unknown) => { r._body = data; r._status = status; return r as unknown as VercelResponse; };
  return r as typeof r & VercelResponse;
}

function req(
  body: unknown = {},
  method = 'POST',
): VercelRequest {
  return { method, headers: {}, query: {}, body, socket: {} } as unknown as VercelRequest;
}

const USER = { id: 'u1', email: 'alice@example.com', sessionId: 'sess_1' };
const VALID_BODY = { cycleData: { cycleLength: 28, lastPeriodStart: '2026-11-01' } };

describe('predict-ovulation security invariants', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
  });

  // ROUTES registration guard: handler must be dispatched through api/router.
  // A stray top-level api/ file would consume a Hobby-plan function slot.
  it('is registered in ROUTES under predict-ovulation', () => {
    expect(ROUTES['predict-ovulation']).toBeDefined();
  });

  // OPTIONS preflight must succeed before auth — CORS pre-flight checks happen
  // before credentials are attached; a 401 here would block the browser entirely.
  it('returns 200 for OPTIONS without checking auth', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await handler(req({}, 'OPTIONS'), res);
    expect(res._status).toBe(200);
    expect(getAuthUser).not.toHaveBeenCalled();
  });

  it('returns 405 for non-POST methods without calling auth', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
      vi.mocked(getAuthUser).mockResolvedValue(null);
      const res = mockRes();
      await handler(req({}, method), res);
      expect(res._status, method).toBe(405);
      expect(getAuthUser, method).not.toHaveBeenCalled();
    }
  });

  // Auth invariant: an unauthenticated request must be rejected.
  // The endpoint handles personal reproductive health data; a prediction
  // must not be returned to a session-less caller.
  it('returns 401 when getAuthUser returns null', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await handler(req(VALID_BODY), res);
    expect(res._status).toBe(401);
  });

  it('returns 400 for missing cycleLength', async () => {
    const res = mockRes();
    await handler(req({ cycleData: { lastPeriodStart: '2026-11-01' } }), res);
    expect(res._status).toBe(400);
  });

  it('returns 400 for cycleLength below minimum (18)', async () => {
    const res = mockRes();
    await handler(req({ cycleData: { cycleLength: 17, lastPeriodStart: '2026-11-01' } }), res);
    expect(res._status).toBe(400);
  });

  it('returns 400 for cycleLength above maximum (60)', async () => {
    const res = mockRes();
    await handler(req({ cycleData: { cycleLength: 61, lastPeriodStart: '2026-11-01' } }), res);
    expect(res._status).toBe(400);
  });

  it('returns 400 for a missing lastPeriodStart', async () => {
    const res = mockRes();
    await handler(req({ cycleData: { cycleLength: 28 } }), res);
    expect(res._status).toBe(400);
  });

  it('returns 200 with a prediction on valid input', async () => {
    const res = mockRes();
    await handler(req(VALID_BODY), res);
    expect(res._status).toBe(200);
    const { prediction } = res._body as { prediction: Record<string, unknown> };
    expect(prediction.predictedOvulationDate).toBe('2026-11-15');
    // Same window as the calendar and Home (ovulation - 5 to + 1), QA 2026-12-21.
    expect(prediction.fertileWindowStart).toBe('2026-11-10');
    expect(prediction.fertileWindowEnd).toBe('2026-11-16');
    expect(['low', 'medium', 'high']).toContain(prediction.confidence);
  });
});
