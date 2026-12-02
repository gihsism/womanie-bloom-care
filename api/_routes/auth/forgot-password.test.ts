import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('../../_lib/ratelimit.js', () => ({ checkAndConsume: vi.fn() }));
vi.mock('../../_lib/notify.js', () => ({ notifyAdmin: vi.fn() }));
vi.mock('../../_lib/email.js', async (orig) => ({
  ...(await orig<typeof import('../../_lib/email.js')>()),
  emailConfigured: vi.fn(),
  sendEmail: vi.fn(),
}));

import handler, { SENT_MESSAGE } from './forgot-password';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { emailConfigured, sendEmail } from '../../_lib/email.js';
import { notifyAdmin } from '../../_lib/notify.js';
import { hashResetToken } from '../../_lib/password-reset.js';

function mockRes() {
  const r = { _status: 200, _body: null as unknown } as { _status: number; _body: unknown } & VercelResponse;
  r.status = ((c: number) => { r._status = c; return r; }) as VercelResponse['status'];
  r.json = ((b: unknown) => { r._body = b; return r; }) as VercelResponse['json'];
  (r as { setHeader: unknown }).setHeader = vi.fn();
  return r;
}
const req = (body: unknown, method = 'POST') => ({ method, headers: { 'x-forwarded-for': '1.2.3.4' }, body }) as unknown as VercelRequest;
const OK = { ok: true, remaining: 1, limit: 5, retryInSec: 0 };

describe('auth/forgot-password', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(checkAndConsume).mockResolvedValue(OK);
    vi.mocked(emailConfigured).mockReturnValue(true);
    vi.mocked(sendEmail).mockReset();
    vi.mocked(sendEmail).mockResolvedValue(true);
    vi.mocked(checkAndConsume).mockClear();
    vi.mocked(notifyAdmin).mockReset();
    query.mockReset();
    query.mockImplementation(async (text: string) => (text.startsWith('SELECT id, email') ? [{ id: 'user_1', email: 'ux@test.com' }] : []));
  });
  afterEach(() => vi.useRealTimers());

  const run = async (body: unknown) => {
    const res = mockRes();
    const p = handler(req(body), res);
    await vi.runAllTimersAsync();
    await p;
    return res;
  };

  it('rejects anything but POST, and a malformed email', async () => {
    const res = mockRes();
    await handler(req({}, 'GET'), res);
    expect(res._status).toBe(405);
    expect((await run({ email: 'not-an-email' }))._status).toBe(400);
  });

  it('emails a one-hour link to the real site and stores only the hash of its secret', async () => {
    const res = await run({ email: '  UX@Test.com ' });
    expect(res._status).toBe(200);
    expect(res._body).toEqual({ ok: true, message: SENT_MESSAGE });
    expect(query).toHaveBeenCalledWith('SELECT id, email FROM auth_users WHERE email = $1', ['ux@test.com']);

    const msg = vi.mocked(sendEmail).mock.calls[0][0];
    expect(msg.to).toBe('ux@test.com');
    const link = msg.text.match(/https:\/\/\S+/)![0];
    expect(link).toMatch(/^https:\/\/womanie\.info\/auth\/reset-password\?token=[A-Za-z0-9_-]{43}$/);
    const token = new URL(link).searchParams.get('token')!;

    const insert = query.mock.calls.find(([t]) => String(t).startsWith('INSERT INTO password_reset_tokens'))!;
    const [, [, userId, storedHash, expiresAt]] = insert;
    expect(userId).toBe('user_1');
    expect(storedHash).toBe(hashResetToken(token));
    expect(JSON.stringify(insert)).not.toContain(token);
    const ttl = Date.parse(expiresAt) - Date.now();
    expect(ttl).toBeGreaterThan(59 * 60_000);
    expect(ttl).toBeLessThanOrEqual(60 * 60_000);
  });

  it('a doctor link brings her back to the doctor login afterwards', async () => {
    await run({ email: 'doc@test.com', doctor: true });
    expect(vi.mocked(sendEmail).mock.calls[0][0].text).toMatch(/reset-password\?token=[\w-]{43}&doctor=1/);
  });

  it('answers exactly the same for an email with no account (and sends nothing)', async () => {
    query.mockImplementation(async () => []);
    const res = await run({ email: 'nobody@test.com' });
    expect(res._status).toBe(200);
    expect(res._body).toEqual({ ok: true, message: SENT_MESSAGE });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('a refused send still gets the same answer, and Alena is told', async () => {
    vi.mocked(sendEmail).mockResolvedValue(false);
    const res = await run({ email: 'ux@test.com' });
    expect(res._status).toBe(200);
    expect(notifyAdmin).toHaveBeenCalled();
  });

  it('without an email provider: 503 with the support fallback, for every email alike', async () => {
    vi.mocked(emailConfigured).mockReturnValue(false);
    const res = await run({ email: 'ux@test.com' });
    expect(res._status).toBe(503);
    expect(res._body).toMatchObject({ fallback: 'support' });
    expect(query).not.toHaveBeenCalled();
  });

  it('before migration 028: the same 503 fallback, decided before looking up the account', async () => {
    query.mockImplementation(async (text: string) => {
      if (text.includes('FROM password_reset_tokens')) throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
      return [{ id: 'user_1', email: 'ux@test.com' }];
    });
    const res = await run({ email: 'nobody@test.com' });
    expect(res._status).toBe(503);
    expect(query.mock.calls.some(([t]) => String(t).includes('FROM auth_users'))).toBe(false);
  });

  it('rate limits per IP and per email', async () => {
    vi.mocked(checkAndConsume).mockResolvedValueOnce(OK).mockResolvedValueOnce({ ok: false, remaining: 0, limit: 5, retryInSec: 60 });
    const res = await run({ email: 'ux@test.com' });
    expect(res._status).toBe(429);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(vi.mocked(checkAndConsume).mock.calls.map((c) => c[0])).toEqual(['pwreset-ip', 'pwreset-email']);
  });
});
