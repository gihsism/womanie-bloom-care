import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './feed';
import { hashFeedToken, newFeedToken } from '../../_lib/calendar-feed';

const TOKEN = newFeedToken();
const OWNER = 'user_feed_owner';

function mockRes() {
  const r: { _status: number; _body: unknown; headers: Record<string, string> } & Partial<VercelResponse> = { _status: 200, _body: null, headers: {} };
  r.setHeader = ((k: string, v: string) => { r.headers[k.toLowerCase()] = v; return r; }) as never;
  r.status = (c: number) => { r._status = c; return r as unknown as VercelResponse; };
  r.send = ((d: unknown) => { r._body = d; return r; }) as never;
  r.json = ((d: unknown) => { r._body = d; return r; }) as never;
  r.end = (() => r) as never;
  return r as typeof r & VercelResponse;
}
const req = (token: unknown, method = 'GET') =>
  ({ method, headers: { host: 'womanie.info' }, query: token === undefined ? {} : { token } }) as unknown as VercelRequest;

/** The database: one live feed for OWNER under TOKEN's hash. */
function db(opts: { revoked?: boolean } = {}) {
  query.mockImplementation(async (text: string, params: unknown[]) => {
    if (/FROM calendar_feeds WHERE token_hash/.test(text)) {
      return !opts.revoked && params[0] === hashFeedToken(TOKEN) ? [{ user_id: OWNER, prefs: { visits: true, period: true } }] : [];
    }
    if (/FROM profiles/.test(text)) return [{ life_stage: 'menstrual-cycle', pregnancy_due_date: null }];
    if (/FROM appointments/.test(text)) {
      return [{ id: 'apt-9', scheduled_at: new Date(Date.now() + 5 * 86_400_000).toISOString(), duration: 30, consultation_type: 'video', status: 'scheduled', doctor_name: 'X', doctor_title: 'Dr.', practice_address: null }];
    }
    if (/FROM period_tracking/.test(text)) return [{ period_start_date: new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10), period_end_date: null, cycle_length: 28 }];
    return [];
  });
}

describe('GET /api/calendar/feed', () => {
  beforeEach(() => { query.mockReset(); });

  it('serves her feed as text/calendar, private and uncached by shared caches', async () => {
    db();
    const res = mockRes();
    await handler(req(TOKEN), res);
    expect(res._status).toBe(200);
    expect(res.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(res.headers['cache-control']).toMatch(/^private/);
    expect(res.headers['x-robots-tag']).toMatch(/noindex/);
    const body = String(res._body);
    expect(body.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(body).toContain('UID:visit-apt-9@womanie.info');
    expect(body).toContain('SUMMARY:Womanie: appointment');
  });

  it('looks the link up by its SHA-256, never the secret, and reads only that user\'s rows', async () => {
    db();
    await handler(req(TOKEN), mockRes());
    const calls = query.mock.calls as Array<[string, unknown[]]>;
    expect(calls[0][1]).toEqual([hashFeedToken(TOKEN)]);
    for (const [, params] of calls) expect(JSON.stringify(params)).not.toContain(TOKEN);
    for (const [text, params] of calls.slice(1)) {
      if (/^\s*UPDATE/.test(text) || /FROM (profiles|appointments|period_tracking|daily_health_signals|user_app_data|babies|life_events)/.test(text)) {
        expect(params[0], text).toBe(OWNER);
      }
    }
  });

  it('a reset or turned-off link (hash no longer stored) gets 404 and no data is read', async () => {
    db({ revoked: true });
    const res = mockRes();
    await handler(req(TOKEN), res);
    expect(res._status).toBe(404);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('a malformed token is refused before any database read', async () => {
    for (const bad of [undefined, '', 'short', 'x'.repeat(200), "abc' OR 1=1 --".padEnd(40, 'a'), ['a', 'b']]) {
      const res = mockRes();
      await handler(req(bad), res);
      expect(res._status).toBe(404);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('accepts a trailing .ics some calendar apps add', async () => {
    db();
    const res = mockRes();
    await handler(req(`${TOKEN}.ics`), res);
    expect(res._status).toBe(200);
  });

  it('before migration 029: 404, not a 500', async () => {
    query.mockRejectedValue(Object.assign(new Error('relation "calendar_feeds" does not exist'), { code: '42P01' }));
    const res = mockRes();
    await handler(req(TOKEN), res);
    expect(res._status).toBe(404);
  });

  it('only GET and HEAD', async () => {
    const res = mockRes();
    await handler(req(TOKEN, 'POST'), res);
    expect(res._status).toBe(405);
  });
});
