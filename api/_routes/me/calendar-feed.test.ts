import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './calendar-feed';
import { getAuthUser } from '../../_lib/auth.js';
import { DEFAULT_CALENDAR_PREFS, hashFeedToken } from '../../_lib/calendar-feed';

const USER = { id: 'user_cf1', email: 'cf@test.com', sessionId: 's' };

function mockRes() {
  const r: { _status: number; _body: unknown } & Partial<VercelResponse> = { _status: 200, _body: null };
  r.setHeader = vi.fn() as never;
  r.status = (c: number) => { r._status = c; return r as unknown as VercelResponse; };
  r.json = (d: unknown) => { r._body = d; return r as unknown as VercelResponse; };
  return r as typeof r & VercelResponse;
}
const req = (method: string, body?: unknown) => ({ method, headers: {}, body, query: {} }) as unknown as VercelRequest;
const post = async (body: unknown) => { const res = mockRes(); await handler(req('POST', body), res); return res; };

describe('me/calendar-feed', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
    query.mockResolvedValue([{ prefs: DEFAULT_CALENDAR_PREFS, enabled: true, created_at: 'x', last_fetched_at: null }]);
  });

  it('requires a session', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null);
    const res = mockRes();
    await handler(req('GET'), res);
    expect(res._status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it('turning on returns a new secret once and stores only its hash, for her own row', async () => {
    const res = await post({ action: 'enable' });
    expect(res._status).toBe(200);
    const { token } = res._body as { token: string };
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [text, params] = query.mock.calls[0] as [string, unknown[]];
    expect(text).toMatch(/INSERT INTO calendar_feeds/);
    expect(params[0]).toBe(USER.id);
    expect(params[1]).toBe(hashFeedToken(token));
    expect(JSON.stringify(params)).not.toContain(token);
  });

  it('reset replaces the hash (the old link stops working) and keeps her choices', async () => {
    const a = (await post({ action: 'enable' }))._body as { token: string };
    const b = (await post({ action: 'reset' }))._body as { token: string };
    expect(b.token).not.toBe(a.token);
    const [text, params] = query.mock.calls[1] as [string, unknown[]];
    expect(text).toMatch(/SET token_hash = EXCLUDED\.token_hash/);
    expect(text).toMatch(/prefs = calendar_feeds\.prefs \|\|/);
    expect(params[1]).toBe(hashFeedToken(b.token));
  });

  it('turning off removes the hash', async () => {
    const res = await post({ action: 'disable' });
    expect(res._status).toBe(200);
    const [text, params] = query.mock.calls[0] as [string, unknown[]];
    expect(text).toMatch(/SET token_hash = NULL/);
    expect(params).toEqual([USER.id]);
  });

  it('saves known switches only', async () => {
    expect((await post({ action: 'prefs', prefs: { fertile: true } }))._status).toBe(200);
    const [, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params[0]).toBe(USER.id);
    expect(JSON.parse(params[2] as string)).toEqual({ fertile: true });
    query.mockClear();
    expect((await post({ action: 'prefs', prefs: { labs: true } }))._status).toBe(400);
    expect((await post({ action: 'prefs', prefs: { fertile: 'yes' } }))._status).toBe(400);
    expect((await post({ action: 'drop' }))._status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it('GET never returns the link or its hash', async () => {
    query.mockResolvedValue([{ enabled: true, prefs: DEFAULT_CALENDAR_PREFS, created_at: '2026-12-01', last_fetched_at: '2026-12-02', token_hash: 'abc' }]);
    const res = mockRes();
    await handler(req('GET'), res);
    expect(res._body).toEqual({ available: true, enabled: true, prefs: DEFAULT_CALENDAR_PREFS, created_at: '2026-12-01', last_fetched_at: '2026-12-02' });
    expect((query.mock.calls[0] as [string])[0]).not.toMatch(/SELECT[^;]*\btoken_hash\b\s*,/);
  });

  it('before migration 029: GET says not available, POST answers 503', async () => {
    query.mockRejectedValue(Object.assign(new Error('missing'), { code: '42P01' }));
    const res = mockRes();
    await handler(req('GET'), res);
    expect((res._body as { available: boolean }).available).toBe(false);
    expect((await post({ action: 'enable' }))._status).toBe(503);
  });
});
