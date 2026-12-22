import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import * as jose from 'jose';
import { getAuthSecret } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { readCookie, safeEqual, clearStateCookie, STATE_COOKIE } from '../../_lib/oauth-state.js';
import { errSummary } from '../../_lib/log-safe.js';

// Fields read from Google's v2 userinfo response.
interface GoogleUserInfo {
  id?: string;
  email?: string;
  verified_email?: boolean;
  name?: string;
  picture?: string;
}

async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const { code, state } = req.query;
    if (!code || typeof code !== 'string') {
      return res.redirect(302, '/auth/login?error=no_code');
    }

    // CSRF check: the `state` Google echoed back must match the cookie we
    // set at /api/auth/google. Reject before spending the code otherwise.
    const cookieState = readCookie(req.headers.cookie, STATE_COOKIE);
    if (typeof state !== 'string' || !safeEqual(state, cookieState)) {
      return res.redirect(302, '/auth/login?error=bad_state');
    }

    const siteUrl = process.env.SITE_URL || 'https://womanie.info';
    const redirectUri = `${siteUrl}/api/auth/callback`;

    // Exchange code for tokens
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResp.ok) {
      // Status only: Google's error body is not needed to debug and is never logged.
      console.error('Token exchange failed:', tokenResp.status);
      return res.redirect(302, '/auth/login?error=token_failed');
    }

    const tokens = (await tokenResp.json()) as { access_token?: string };

    // Get user info
    const userResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!userResp.ok) {
      return res.redirect(302, '/auth/login?error=userinfo_failed');
    }

    const googleUser = (await userResp.json()) as GoogleUserInfo;
    // The email is used to find (and link to) an existing account below, so
    // it must be one Google has verified; an unverified address would let
    // its holder sign into someone else's Womanie account.
    if (!googleUser?.id || !googleUser?.email || googleUser.verified_email === false) {
      return res.redirect(302, '/auth/login?error=unverified_email');
    }
    const sql = neon(process.env.DATABASE_URL!);

    // Find or create user
    let isNewUser = false;
    let users = await sql.query('SELECT * FROM auth_users WHERE google_id = $1', [googleUser.id]);

    if (users.length === 0) {
      // Check by email
      users = await sql.query('SELECT * FROM auth_users WHERE email = $1', [googleUser.email]);

      if (users.length === 0) {
        // Create new user — both inserts in one transaction so a partial
        // failure can't leave an auth_users row without a profiles row.
        const userId = 'user_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
        await sql.transaction([
          sql.query(
            'INSERT INTO auth_users (id, email, name, avatar_url, google_id) VALUES ($1, $2, $3, $4, $5)',
            [userId, googleUser.email, googleUser.name, googleUser.picture, googleUser.id]
          ),
          sql.query(
            'INSERT INTO profiles (id, full_name, life_stage) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
            [userId, googleUser.name, 'menstrual-cycle']
          ),
        ]);
        users = [{ id: userId, email: googleUser.email, name: googleUser.name, avatar_url: googleUser.picture, google_id: googleUser.id }];
        isNewUser = true;
      } else if (users[0].password_hash) {
        // Link Google ID to an existing email+password account. Password
        // signup never verified that address, so the password may belong
        // to someone who registered it before its real owner (pre-account
        // takeover). Google has verified it: the owner is the one signing
        // in now. Drop the unverified password and every existing session
        // in the same transaction; she can set a new password in Settings.
        await sql.transaction([
          sql.query(
            'UPDATE auth_users SET google_id = $1, name = $2, avatar_url = $3, password_hash = NULL WHERE id = $4',
            [googleUser.id, googleUser.name, googleUser.picture, users[0].id]
          ),
          sql.query('DELETE FROM auth_sessions WHERE user_id = $1', [users[0].id]),
        ]);
      } else {
        // Link Google ID to existing email user
        await sql.query('UPDATE auth_users SET google_id = $1, name = $2, avatar_url = $3 WHERE id = $4',
          [googleUser.id, googleUser.name, googleUser.picture, users[0].id]);
      }
    }

    const user = users[0];

    // Create session
    const sessionId = 'sess_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await sql.query(
      'INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)',
      [sessionId, user.id, expiresAt.toISOString()]
    );

    // Create JWT with session info
    const token = await new jose.SignJWT({
      sub: user.id,
      sid: sessionId,
      email: user.email,
      name: user.name,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('30d')
      .sign(getAuthSecret());

    // Set the session cookie and clear the now-consumed CSRF state cookie.
    res.setHeader('Set-Cookie', [
      `womanie_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`,
      clearStateCookie(),
    ]);
    // First sign-in gets the short welcome tour; returning users go straight
    // to their own Home page.
    res.redirect(302, isNewUser ? '/welcome' : '/dashboard');
  } catch (error) {
    // Log full details server-side (also captured by Sentry); never leak
    // internal error messages to the client. Redirect to login with a
    // generic code, consistent with the other failure paths above.
    console.error('Auth callback error:', errSummary(error));
    return res.redirect(302, '/auth/login?error=auth_failed');
  }
}

export default withSentry(handler);
