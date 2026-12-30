import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { bodyObject, MAX_PASSWORD } from '../../_lib/input.js';
import { withSentry } from '../../_lib/sentry.js';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { clientIp, hashResetToken, isMissingTable, isResetTokenShape } from '../../_lib/password-reset.js';
import { errSummary } from '../../_lib/log-safe.js';

// POST /api/auth/reset-password  { token, password }
//
// Sets a new password with the secret from the emailed link. The link is
// used up in the same statement that changes the password, so it works
// exactly once, and only within its hour. Afterwards every session of the
// account is signed out (anyone who had the old password is out) and any
// other unused links for it stop working.

const PER_IP_PER_DAY = 30;
export const EXPIRED = 'This link has expired or was already used. Ask for a new one.';

async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const limit = await checkAndConsume('pwreset-confirm-ip', clientIp(req.headers, req.socket?.remoteAddress), PER_IP_PER_DAY);
  if (!limit.ok) return res.status(429).json({ error: 'Too many attempts. Please try again tomorrow.' });

  const { token, password } = bodyObject(req.body);
  if (!isResetTokenShape(token)) return res.status(400).json({ error: EXPIRED, code: 'invalid_token' });
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Your new password needs at least 8 characters.', code: 'weak_password' });
  }
  if (password.length > MAX_PASSWORD) return res.status(400).json({ error: 'That password is too long.', code: 'weak_password' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const hash = await bcrypt.hash(password, 10);
    // One statement: use up the link and set the password together.
    const rows = await sql.query(
      `WITH t AS (
         UPDATE password_reset_tokens SET used_at = now()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
          RETURNING user_id
       )
       UPDATE auth_users u SET password_hash = $2 FROM t WHERE u.id = t.user_id
       RETURNING u.id`,
      [hashResetToken(token), hash],
    ) as Array<{ id: string }>;
    if (rows.length === 0) return res.status(400).json({ error: EXPIRED, code: 'invalid_token' });

    const userId = rows[0].id;
    try {
      await sql.transaction([
        sql.query('DELETE FROM auth_sessions WHERE user_id = $1', [userId]),
        sql.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]),
      ]);
    } catch (e) {
      // The password is already changed; report it, don't fail her reset.
      console.error('reset-password: signing out old sessions failed:', errSummary(e));
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    if (isMissingTable(error)) return res.status(400).json({ error: EXPIRED, code: 'invalid_token' });
    console.error('reset-password error:', errSummary(error));
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}

export default withSentry(handler);
