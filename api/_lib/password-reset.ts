import { createHash, randomBytes } from 'node:crypto';

// Shared by auth/forgot-password and auth/reset-password.

/** How long an emailed link works. */
export const RESET_TTL_MS = 60 * 60 * 1000;

/** The secret that goes in the link (never stored) and its stored hash. */
export function newResetToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashResetToken(token) };
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A link secret as we hand them out: 43 base64url characters. */
export function isResetTokenShape(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);
}

/**
 * The link in the email. Always the real site (never the request's Host
 * header, which a caller could set to their own domain to harvest links).
 */
export function resetLink(token: string, doctor: boolean): string {
  const origin = (process.env.APP_ORIGIN || 'https://womanie.info').replace(/\/$/, '');
  return `${origin}/auth/reset-password?token=${token}${doctor ? '&doctor=1' : ''}`;
}

/** Postgres "relation does not exist": migration 028 not applied yet. */
export function isMissingTable(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === '42P01';
}

export function clientIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const fwd = headers['x-forwarded-for'];
  return (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') || fallback || 'unknown';
}
