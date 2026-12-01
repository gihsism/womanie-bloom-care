import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('../../_lib/ratelimit.js', () => ({ checkAndConsume: vi.fn() }));

import handler from './subscribe';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { ROUTES } from '../../router';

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

function mockReq(
  b: unknown = { email: 'user@example.com' },
  method = 'POST',
  ip = '1.2.3.4',
): VercelRequest {
  return {
    method,
    headers: { 'x-forwarded-for': ip },
    body: b,
    socket: { remoteAddress: ip },
  } as unknown as VercelRequest;
}

describe('newsletter/subscribe security invariants', () => {
  beforeEach(() => {
    vi.mocked(checkAndConsume)
      .mockReset()
      .mockResolvedValue({ ok: true, remaining: 19, limit: 20, retryInSec: 0 });
    query.mockReset();
    query.mockResolvedValue([]);
  });

  // ROUTES registration guard: the handler must be dispatched through api/router,
  // not as a standalone top-level api/ file. The Hobby plan caps the deployment at
  // 12 serverless functions; a stray file would silently consume one slot.
  it('is registered in ROUTES under newsletter/subscribe', () => {
    expect(ROUTES['newsletter/subscribe']).toBeDefined();
  });

  it('returns 405 for non-POST methods', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
      const res = mockRes();
      await handler(mockReq({ email: 'user@example.com' }, method), res);
      expect(res._status).toBe(405);
    }
  });

  // Rate-limit-before-DB invariant: checkAndConsume must fire before any
  // database INSERT. If the order were reversed, a scripted attacker who
  // triggers the rate limit on the first call could have already performed
  // DB work in that call. Verifying that query is never called when the
  // rate limit fires confirms the correct execution order.
  it('fires the rate limit check before the DB query', async () => {
    vi.mocked(checkAndConsume).mockResolvedValue({ ok: false, remaining: 0, limit: 20, retryInSec: 60 });
    const res = mockRes();
    await handler(mockReq(), res);
    expect(res._status).toBe(429);
    expect(query).not.toHaveBeenCalled();
  });

  it('returns 429 with retryInSec when the rate limit is exhausted', async () => {
    vi.mocked(checkAndConsume).mockResolvedValue({ ok: false, remaining: 0, limit: 20, retryInSec: 60 });
    const res = mockRes();
    await handler(mockReq(), res);
    expect(res._status).toBe(429);
    const b = res._body as { retryInSec: number };
    expect(b.retryInSec).toBe(60);
  });

  it('returns 400 when email is missing', async () => {
    const res = mockRes();
    await handler(mockReq({}), res);
    expect(res._status).toBe(400);
  });

  it('returns 400 when email is malformed', async () => {
    const res = mockRes();
    await handler(mockReq({ email: 'not-an-email' }), res);
    expect(res._status).toBe(400);
  });

  it('returns 400 when email exceeds 254 characters', async () => {
    // RFC 5321 limit; the check prevents junk rows that could break uniqueness
    // indexes and inflate storage.
    const res = mockRes();
    await handler(mockReq({ email: 'a'.repeat(250) + '@b.com' }), res);
    expect(res._status).toBe(400);
  });

  // Email enumeration prevention: the endpoint must return 200 whether or not
  // the address is already on the list. The INSERT uses ON CONFLICT DO NOTHING,
  // so the handler never distinguishes a new subscription from a duplicate.
  // If it returned 409 for a duplicate, any script could probe the subscriber
  // list by watching for status changes — a privacy breach against subscribers
  // who have not consented to their membership being disclosed.
  it('returns 200 on a fresh subscription', async () => {
    const res = mockRes();
    await handler(mockReq(), res);
    expect(res._status).toBe(200);
    expect((res._body as { ok: boolean }).ok).toBe(true);
  });

  it('returns 200 when the email is already subscribed (no enumeration leak)', async () => {
    // Simulates ON CONFLICT DO NOTHING: query resolves but affects 0 rows.
    // The handler must not inspect the result or change the response code.
    query.mockResolvedValue([]);
    const res = mockRes();
    await handler(mockReq({ email: 'existing@example.com' }), res);
    expect(res._status).toBe(200);
    expect((res._body as { ok: boolean }).ok).toBe(true);
  });

  // Normalisation guard: emails are lowercased before storage, so
  // A@EXAMPLE.COM and a@example.com hit the same ON CONFLICT slot and
  // the enumeration prevention above holds regardless of case.
  it('stores the email in lower-case', async () => {
    const res = mockRes();
    await handler(mockReq({ email: 'User@Example.COM' }), res);
    expect(res._status).toBe(200);
    const [, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params[0]).toBe('user@example.com');
  });
});
