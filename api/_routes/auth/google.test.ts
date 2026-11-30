import { describe, it, expect, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../../_lib/auth.js', () => ({
  getAuthUser: vi.fn(),
  requireAuthUser: vi.fn(),
  getAuthSecret: vi.fn(() => new TextEncoder().encode('x'.repeat(40))),
}));
vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './google';
import { ROUTES } from '../../router';

function mockRes() {
  const headers: Record<string, string | string[]> = {};
  let redirectUrl = '';
  let redirectStatus = 0;
  return {
    get _redirectUrl() { return redirectUrl; },
    get _redirectStatus() { return redirectStatus; },
    get _headers() { return headers; },
    setHeader: vi.fn((name: string, value: string | string[]) => {
      headers[name.toLowerCase()] = value;
    }),
    redirect: (_code: number, url: string) => {
      redirectStatus = _code;
      redirectUrl = url;
    },
  } as unknown as VercelResponse & {
    readonly _redirectUrl: string;
    readonly _redirectStatus: number;
    readonly _headers: Record<string, string | string[]>;
  };
}

function mockReq(): VercelRequest {
  return { method: 'GET', headers: {} } as unknown as VercelRequest;
}

describe('auth/google security invariants', () => {
  it('is routed through api/router (no new top-level function)', () => {
    expect(ROUTES['auth/google']).toBe(handler);
  });

  it('redirects to the Google OAuth authorization endpoint with status 302', () => {
    const res = mockRes();
    handler(mockReq(), res);
    expect(res._redirectStatus).toBe(302);
    expect(res._redirectUrl).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  });

  // Core CSRF invariant: the state token planted in the HttpOnly cookie and the
  // state parameter sent to Google must be identical. /api/auth/callback verifies
  // the returned `state` against that cookie. If the two values ever diverged —
  // e.g. one hard-coded, left empty, or generated independently — the callback
  // check would always fail (breaking login) or always pass (nullifying CSRF
  // protection), allowing an attacker to force a victim into the attacker's
  // Google session (login CSRF / session fixation).
  it('state-cookie pairing: state in redirect URL equals the value in the CSRF cookie', () => {
    const res = mockRes();
    handler(mockReq(), res);

    const cookie = res._headers['set-cookie'] as string;
    const cookieState = cookie?.match(/womanie_oauth_state=([^;]+)/)?.[1];
    expect(cookieState).toBeTruthy();

    const redirectState = new URL(res._redirectUrl).searchParams.get('state');
    expect(redirectState).toBeTruthy();

    expect(redirectState).toBe(cookieState);
  });

  // HttpOnly prevents any JavaScript (including injected XSS) from reading the
  // CSRF state cookie. Without it, an XSS on any page could steal the state,
  // synthesize a matching callback URL, and bypass the CSRF guard entirely.
  it('CSRF cookie carries HttpOnly', () => {
    const res = mockRes();
    handler(mockReq(), res);
    expect(res._headers['set-cookie']).toMatch(/HttpOnly/i);
  });

  // Secure ensures the cookie is only sent over HTTPS. Without it, a network
  // observer on a plain-HTTP path could intercept the state token and forge a
  // matching callback, turning a passive MITM into an active login CSRF.
  it('CSRF cookie carries Secure', () => {
    const res = mockRes();
    handler(mockReq(), res);
    expect(res._headers['set-cookie']).toMatch(/Secure/i);
  });

  // SameSite=Lax prevents the cookie from riding along on cross-site sub-resource
  // requests while still allowing it on the top-level navigation that Google sends
  // back after the user authenticates — the natural shape of an OAuth redirect.
  it('CSRF cookie carries SameSite=Lax', () => {
    const res = mockRes();
    handler(mockReq(), res);
    expect(res._headers['set-cookie']).toMatch(/SameSite=Lax/i);
  });

  // A short Max-Age bounds the replay window for a leaked or intercepted token.
  // The user bounces to Google and straight back; 10 minutes (600 s) is ample
  // while keeping the attack surface tight.
  it('CSRF cookie has a short Max-Age (at most 600 seconds / 10 minutes)', () => {
    const res = mockRes();
    handler(mockReq(), res);
    const match = (res._headers['set-cookie'] as string)?.match(/Max-Age=(\d+)/i);
    expect(match).not.toBeNull();
    const maxAge = parseInt(match![1], 10);
    expect(maxAge).toBeGreaterThan(0);
    expect(maxAge).toBeLessThanOrEqual(600);
  });

  // A static or predictable state defeats CSRF protection: an attacker who knows
  // or guesses the value can craft a matching callback URL without intercepting
  // any traffic. Each call must mint a fresh cryptographically random token.
  it('each call mints a unique state token (not static or predictable)', () => {
    const res1 = mockRes();
    const res2 = mockRes();
    handler(mockReq(), res1);
    handler(mockReq(), res2);

    const state1 = new URL(res1._redirectUrl).searchParams.get('state');
    const state2 = new URL(res2._redirectUrl).searchParams.get('state');
    expect(state1).toBeTruthy();
    expect(state2).toBeTruthy();
    expect(state1).not.toBe(state2);
  });
});
