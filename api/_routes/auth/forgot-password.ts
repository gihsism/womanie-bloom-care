import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { bodyObject, isEmailLike } from '../../_lib/input.js';
import { withSentry } from '../../_lib/sentry.js';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { emailConfigured, passwordResetEmail, sendEmail } from '../../_lib/email.js';
import { notifyAdmin } from '../../_lib/notify.js';
import { RESET_TTL_MS, clientIp, isMissingTable, newResetToken, resetLink } from '../../_lib/password-reset.js';
import { errSummary } from '../../_lib/log-safe.js';

// POST /api/auth/forgot-password  { email, doctor? }
//
// Emails a one-hour, one-time link to choose a new password. The answer is
// the same whether or not an account exists for the email, so this cannot
// be used to find out who has an account. Without an email provider (or
// before migration 028) it answers 503 { fallback: 'support' } for every
// email alike, and the page offers "write to support" instead.

const PER_IP_PER_DAY = 20;
const PER_EMAIL_PER_DAY = 5;
export const SENT_MESSAGE = 'If an account exists for this email, a link to choose a new password is on its way.';
const UNAVAILABLE = { error: 'Password reset by email is not available right now. Please write to support@womanie.info.', fallback: 'support' };

async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, doctor } = bodyObject(req.body);
  if (!isEmailLike(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  const emailKey = email.trim().toLowerCase();

  const byIp = await checkAndConsume('pwreset-ip', clientIp(req.headers, req.socket?.remoteAddress), PER_IP_PER_DAY);
  const byEmail = byIp.ok ? await checkAndConsume('pwreset-email', emailKey, PER_EMAIL_PER_DAY) : byIp;
  if (!byIp.ok || !byEmail.ok) {
    return res.status(429).json({ error: 'Too many reset requests. Please try again tomorrow, or write to support@womanie.info.' });
  }

  if (!emailConfigured()) return res.status(503).json(UNAVAILABLE);

  try {
    const sql = neon(process.env.DATABASE_URL!);
    // Before migration 028 the table is missing: find out for every email
    // alike (only an existing account would reach the INSERT below).
    await sql.query('SELECT 1 FROM password_reset_tokens LIMIT 0', []);
    const users = await sql.query('SELECT id, email FROM auth_users WHERE email = $1', [emailKey]) as Array<{ id: string; email: string }>;
    if (users.length > 0) {
      const user = users[0];
      const { token, hash } = newResetToken();
      await sql.query(
        'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
        ['prt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20), user.id, hash, new Date(Date.now() + RESET_TTL_MS).toISOString()],
      );
      const sent = await sendEmail(passwordResetEmail(user.email, resetLink(token, doctor === true)));
      // Same answer as for an unknown email (a different one would tell who
      // has an account); Alena hears about it instead.
      if (!sent) await notifyAdmin('Womanie: a password reset email could not be sent (email provider refused). Check RESEND_API_KEY / EMAIL_FROM.');
    } else {
      // Roughly the time a real send takes, so the answer's speed gives
      // nothing away either.
      await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 250)));
    }
    return res.status(200).json({ ok: true, message: SENT_MESSAGE });
  } catch (error) {
    if (isMissingTable(error)) return res.status(503).json(UNAVAILABLE);
    console.error('forgot-password error:', errSummary(error));
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}

export default withSentry(handler);
