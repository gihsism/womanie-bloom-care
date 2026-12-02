import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
const transaction = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query, transaction }) }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('../../_lib/ratelimit.js', () => ({ checkAndConsume: vi.fn() }));
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn(async () => '$2b$10$newHash') } }));

import handler, { EXPIRED } from './reset-password';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { hashResetToken, newResetToken } from '../../_lib/password-reset.js';

function mockRes() {
  const r = { _status: 200, _body: null as unknown } as { _status: number; _body: unknown } & VercelResponse;
  r.status = ((c: number) => { r._status = c; return r; }) as VercelResponse['status'];
  r.json = ((b: unknown) => { r._body = b; return r; }) as VercelResponse['json'];
  return r;
}
const call = async (body: unknown) => {
  const res = mockRes();
  await handler({ method: 'POST', headers: {}, body } as unknown as VercelRequest, res);
  return res;
};

describe('auth/reset-password', () => {
  const { token } = newResetToken();

  beforeEach(() => {
    vi.mocked(checkAndConsume).mockResolvedValue({ ok: true, remaining: 1, limit: 30, retryInSec: 0 });
    query.mockReset();
    query.mockResolvedValue([{ id: 'user_1' }]);
    transaction.mockReset();
    transaction.mockResolvedValue([]);
  });

  it('sets the new password, using up the link in the same statement', async () => {
    const res = await call({ token, password: 'a-new-password' });
    expect(res._status).toBe(200);
    const [sqlText, params] = query.mock.calls[0];
    expect(sqlText).toMatch(/UPDATE password_reset_tokens SET used_at = now\(\)\s+WHERE token_hash = \$1 AND used_at IS NULL AND expires_at > now\(\)/);
    expect(sqlText).toMatch(/UPDATE auth_users u SET password_hash = \$2/);
    expect(params).toEqual([hashResetToken(token), '$2b$10$newHash']);
  });

  it('signs out every session of the account and voids its other links', async () => {
    await call({ token, password: 'a-new-password' });
    const calls = query.mock.calls.slice(1).map(([t, p]) => [String(t), p]);
    expect(calls).toContainEqual(['DELETE FROM auth_sessions WHERE user_id = $1', ['user_1']]);
    expect(calls.some(([t]) => /UPDATE password_reset_tokens SET used_at = now\(\) WHERE user_id = \$1 AND used_at IS NULL/.test(t as string))).toBe(true);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('an expired, used or unknown link changes nothing', async () => {
    query.mockResolvedValue([]);
    const res = await call({ token, password: 'a-new-password' });
    expect(res._status).toBe(400);
    expect(res._body).toEqual({ error: EXPIRED, code: 'invalid_token' });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('a malformed link is refused before touching the database', async () => {
    for (const bad of [undefined, '', 'short', token + 'x', "'; DROP TABLE x;--aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]) {
      const res = await call({ token: bad, password: 'a-new-password' });
      expect(res._status).toBe(400);
      expect((res._body as { code: string }).code).toBe('invalid_token');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('a password under 8 characters is refused', async () => {
    const res = await call({ token, password: 'short' });
    expect(res._status).toBe(400);
    expect((res._body as { code: string }).code).toBe('weak_password');
    expect(query).not.toHaveBeenCalled();
  });

  it('before migration 028 a link simply counts as expired', async () => {
    query.mockRejectedValue(Object.assign(new Error('relation does not exist'), { code: '42P01' }));
    const res = await call({ token, password: 'a-new-password' });
    expect(res._status).toBe(400);
  });

  it('rate limits attempts per IP', async () => {
    vi.mocked(checkAndConsume).mockResolvedValue({ ok: false, remaining: 0, limit: 30, retryInSec: 60 });
    const res = await call({ token, password: 'a-new-password' });
    expect(res._status).toBe(429);
    expect(query).not.toHaveBeenCalled();
  });
});
