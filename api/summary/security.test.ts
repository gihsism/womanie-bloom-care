import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
const checkAndConsume = vi.fn();
vi.mock('../_lib/ratelimit.js', () => ({ checkAndConsume: (...a: unknown[]) => checkAndConsume(...a) }));
vi.mock('../_lib/anthropic.js', () => ({
  callAnthropicWithRetry: vi.fn(),
  SONNET_MODEL: 'test-model',
  SONNET_NO_THINKING: {},
  replyText: (d: { text?: string }) => d.text,
}));

import generate from './generate.js';
import panel from './panel.js';
import { getAuthUser } from '../_lib/auth.js';

const USER = { id: 'user_sg1', email: 'sg@test.com', sessionId: 'sess_sg1' };

function mockRes() {
  const r = { _status: 200, _body: null as unknown } as unknown as VercelResponse & { _status: number; _body: unknown };
  Object.assign(r, { setHeader: vi.fn(), end: vi.fn() });
  r.status = ((c: number) => { r._status = c; return r; }) as VercelResponse['status'];
  r.json = ((d: unknown) => { r._body = d; return r; }) as VercelResponse['json'];
  return r;
}

function req(method: string, body: unknown = {}): VercelRequest {
  return { method, headers: {}, body } as unknown as VercelRequest;
}

// ─── summary/generate ────────────────────────────────────────────────────────

describe('summary/generate security invariants', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockReset();
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
    // No documents → handler returns early with empty:true; enough for
    // ownership checks without needing to run a Claude call.
    query.mockResolvedValue([]);
    checkAndConsume.mockResolvedValue({ ok: true, remaining: 5, retryInSec: 0 });
    process.env.ANTHROPIC_API_KEY = 'test-key';
  });
  afterEach(() => { delete process.env.ANTHROPIC_API_KEY; });

  // OPTIONS must succeed before auth so CORS preflight is never blocked.
  it('returns 200 for OPTIONS without calling getAuthUser', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await generate(req('OPTIONS'), res);
    expect(res._status).toBe(200);
    expect(query).not.toHaveBeenCalled();
    expect(vi.mocked(getAuthUser)).not.toHaveBeenCalled();
  });

  it('returns 405 for non-POST methods without reading the DB', async () => {
    for (const method of ['GET', 'DELETE', 'PUT', 'PATCH']) {
      query.mockReset();
      const res = mockRes();
      await generate(req(method), res);
      expect(res._status).toBe(405);
      expect(query).not.toHaveBeenCalled();
    }
  });

  // Auth invariant: an unauthenticated request must be refused before any
  // database query. Dropping the getAuthUser check would let any visitor
  // reach the data-fetching logic, then crash on user.id — but only after
  // the first query fires, potentially leaking the fact that the route exists.
  it('returns 401 when the session is invalid and fires no DB queries', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await generate(req('POST'), res);
    expect(res._status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  // Ownership invariant: profiles, health_documents and current_extracted_data
  // reads must all bind the session user's id as $1. If a refactor substituted
  // a client-supplied user_id from the request body, any authenticated user
  // could read another patient's document summaries and extracted medical values.
  it('scopes every data query to the session user id, never a client-supplied value', async () => {
    // Supply a user_id in the body — a refactored handler might trust it.
    const res = mockRes();
    await generate(req('POST', { user_id: 'attacker_id' }), res);
    const dataCalls = (query.mock.calls as [string, unknown[]][]).filter(
      ([sql]) => /FROM (profiles|health_documents|current_extracted_data)/.test(sql),
    );
    expect(dataCalls.length).toBeGreaterThan(0);
    for (const [, params] of dataCalls) {
      expect((params as unknown[])[0]).toBe(USER.id);
      expect((params as unknown[])[0]).not.toBe('attacker_id');
    }
  });

  // Regression guard: confirms the WHERE clauses on health_documents and
  // current_extracted_data use user_id = $1 so a future rename of the
  // column does not silently stop filtering.
  it('SQL for data reads includes user_id = $1', async () => {
    await generate(req('POST'), mockRes());
    const docCall = (query.mock.calls as [string, unknown[]][]).find(
      ([sql]) => /FROM health_documents/.test(sql),
    );
    const extCall = (query.mock.calls as [string, unknown[]][]).find(
      ([sql]) => /FROM current_extracted_data/.test(sql),
    );
    expect(docCall?.[0]).toMatch(/user_id\s*=\s*\$1/);
    expect(extCall?.[0]).toMatch(/user_id\s*=\s*\$1/);
  });
});

// ─── summary/panel ───────────────────────────────────────────────────────────

describe('summary/panel security invariants', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockReset();
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
    // No matching panel rows → handler returns early with empty:true.
    query.mockResolvedValue([]);
    checkAndConsume.mockResolvedValue({ ok: true, remaining: 5, retryInSec: 0 });
    process.env.ANTHROPIC_API_KEY = 'test-key';
  });
  afterEach(() => { delete process.env.ANTHROPIC_API_KEY; });

  it('returns 200 for OPTIONS without calling getAuthUser', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await panel(req('OPTIONS', { panel: 'CBC' }), res);
    expect(res._status).toBe(200);
    expect(query).not.toHaveBeenCalled();
    expect(vi.mocked(getAuthUser)).not.toHaveBeenCalled();
  });

  it('returns 405 for non-POST methods without reading the DB', async () => {
    for (const method of ['GET', 'DELETE', 'PUT', 'PATCH']) {
      query.mockReset();
      const res = mockRes();
      await panel(req(method, { panel: 'CBC' }), res);
      expect(res._status).toBe(405);
      expect(query).not.toHaveBeenCalled();
    }
  });

  it('returns 401 when the session is invalid and fires no DB queries', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await panel(req('POST', { panel: 'CBC' }), res);
    expect(res._status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  // A missing panel parameter is a programming error or a probe; refuse before
  // touching the database.
  it('returns 400 when the panel parameter is missing, without reading the DB', async () => {
    const res = mockRes();
    await panel(req('POST', {}), res);
    expect(res._status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  // Ownership invariant: profiles and current_extracted_data reads must bind
  // the session user's id as $1. Without this, any authenticated user could
  // supply their own panel= and read another patient's lab results summary.
  it('scopes every data query to the session user id, never a client-supplied value', async () => {
    const res = mockRes();
    await panel(req('POST', { panel: 'CBC', user_id: 'attacker_id' }), res);
    const dataCalls = (query.mock.calls as [string, unknown[]][]).filter(
      ([sql]) => /FROM (profiles|current_extracted_data)/.test(sql),
    );
    expect(dataCalls.length).toBeGreaterThan(0);
    for (const [, params] of dataCalls) {
      expect((params as unknown[])[0]).toBe(USER.id);
      expect((params as unknown[])[0]).not.toBe('attacker_id');
    }
  });

  it('SQL for the extracted-values read includes user_id = $1', async () => {
    await panel(req('POST', { panel: 'CBC' }), mockRes());
    const extCall = (query.mock.calls as [string, unknown[]][]).find(
      ([sql]) => /FROM current_extracted_data/.test(sql),
    );
    expect(extCall?.[0]).toMatch(/user_id\s*=\s*\$1/);
  });
});
