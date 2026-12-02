import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// A revoked or rejected doctor cannot edit her directory profile through
// /api/db; a pending one still can (so it is ready for the admin's review).

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './db';
import { getAuthUser } from '../_lib/auth.js';

const USER = { id: 'doc_1', email: 'd@test.com', sessionId: 's1' };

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

const req = (b: unknown) => ({ method: 'POST', headers: {}, body: b }) as unknown as VercelRequest;

function wire(status: string) {
  query.mockImplementation(async (text: string) => {
    if (/verification_status IN \('revoked', 'rejected'\)/.test(text)) {
      return status === 'revoked' || status === 'rejected' ? [{ '?column?': 1 }] : [];
    }
    if (/^UPDATE doctor_profiles/.test(text)) return [{ user_id: USER.id }];
    return [];
  });
}

const edit = { table: 'doctor_profiles', operation: 'update', updateData: { bio: 'new' }, filters: [['user_id', 'eq', USER.id]] };
const ranUpdate = () => query.mock.calls.some(c => /^UPDATE doctor_profiles/.test(String(c[0])));

describe('/api/db: directory profile of a revoked or rejected doctor', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
  });

  it.each(['revoked', 'rejected'])('%s: profile edits are refused and the UPDATE never runs', async (status) => {
    wire(status);
    const res = mockRes();
    await handler(req(edit), res);
    expect(res._status).toBe(403);
    expect(ranUpdate()).toBe(false);
    expect(query.mock.calls[0][1]).toEqual([USER.id]);
  });

  it.each(['revoked', 'rejected'])('%s: an upsert or a photo removal is refused too', async (status) => {
    wire(status);
    for (const body of [
      { table: 'doctor_profiles', operation: 'upsert', upsertData: { user_id: USER.id, bio: 'x' }, upsertOptions: { onConflict: 'user_id' } },
      { table: 'doctor_profiles', operation: 'update', updateData: { avatar_url: null }, filters: [['user_id', 'eq', USER.id]] },
    ]) {
      const res = mockRes();
      await handler(req(body), res);
      expect(res._status).toBe(403);
    }
    expect(query.mock.calls.some(c => /^(UPDATE|INSERT INTO) doctor_profiles/.test(String(c[0])))).toBe(false);
  });

  it.each(['pending', 'approved'])('%s: she can still edit her profile', async (status) => {
    wire(status);
    const res = mockRes();
    await handler(req(edit), res);
    expect(res._status).toBe(200);
    expect(ranUpdate()).toBe(true);
  });

  it('a revoked doctor can still read her own profile (the login page shows the reason)', async () => {
    wire('revoked');
    const res = mockRes();
    await handler(req({ table: 'doctor_profiles', operation: 'select' }), res);
    expect(res._status).toBe(200);
  });
});
