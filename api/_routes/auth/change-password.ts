import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { checkAndConsume } from '../../_lib/ratelimit.js';
import { errSummary } from '../../_lib/log-safe.js';

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const auth = await getAuthUser(req);
  if (!auth) return res.status(401).json({ error: 'Not signed in' });

  // Cap retries so a stolen session can't grind through password guesses.
  const limit = await checkAndConsume('change-password', auth.id, 10);
  if (!limit.ok) {
    return res.status(429).json({
      error: `Too many attempts. Try again in ${Math.ceil(limit.retryInSec / 60)} minutes.`,
    });
  }

  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'newPassword is required' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const sql = neon(process.env.DATABASE_URL!);
    const users = await sql.query('SELECT id, password_hash FROM auth_users WHERE id = $1', [auth.id]);
    if (users.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }
    const user = users[0];
    if (!user.password_hash) {
      // Google-only account setting its FIRST password, so it can also sign
      // in with email + password. The caller is already authenticated by
      // session; the IS NULL guard makes this a one-time set (a password
      // that exists can only be changed with the current one, below).
      const firstHash = await bcrypt.hash(newPassword, 10);
      const updated = await sql.query(
        'UPDATE auth_users SET password_hash = $1 WHERE id = $2 AND password_hash IS NULL RETURNING id',
        [firstHash, auth.id]
      );
      if (updated.length === 0) {
        return res.status(409).json({ error: 'A password was already set. Use your current password to change it.' });
      }
      return res.status(200).json({ success: true, set: true });
    }

    if (typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'currentPassword and newPassword are required' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'New password must differ from current password' });
    }

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    // Both writes must commit or roll back together: if the hash update
    // lands but the session DELETE fails, an attacker holding a stolen
    // session retains access even after the victim resets their password.
    // getAuthUser guarantees sessionId is set when it returns non-null.
    await sql.transaction([
      sql.query(
        'UPDATE auth_users SET password_hash = $1 WHERE id = $2',
        [newHash, auth.id]
      ),
      // Revoke every OTHER session — keeps the caller signed in, boots
      // out anything authenticated with the old password.
      sql.query(
        'DELETE FROM auth_sessions WHERE user_id = $1 AND id != $2',
        [auth.id, auth.sessionId!]
      ),
    ]);

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('change-password error:', errSummary(error));
    return res.status(500).json({ error: 'Failed to change password' });
  }
}

export default withSentry(handler);
