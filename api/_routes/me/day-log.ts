import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { neonDayLogStore, parseDayLogRequest, saveDayLog } from '../../_lib/day-log-merge.js';
import { errSummary } from '../../_lib/log-safe.js';

// Every save to a day's log (daily_health_signals): the daily log form, the
// cycle calendar's day sheet, the pill and ovulation-test ticks, the
// offline queue. Her edit is merged into the day as stored, so nothing
// saved from another card, tab or device is lost
// (api/_lib/day-log-merge.ts).
//
//   POST /api/me/day-log
//        { day: 'yyyy-MM-dd', base: { mood?, symptoms?, discharge?, notes?, intercourse? } | null,
//          next: { ...same fields } }
//     -> { row, created, changed }
//
// The row is always the session user's own (user_id = session id, never
// from the body), as /api/db scopes daily_health_signals by user_id.

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const body = parseDayLogRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Invalid request' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await saveDayLog(neonDayLogStore(sql), user.id, body);
    if (!r.ok) return res.status(409).json({ error: 'Busy, try again' });
    const { ok: _ok, ...out } = r;
    return res.status(200).json(out);
  } catch (error) {
    console.error('me/day-log error:', errSummary(error));
    return res.status(500).json({ error: 'Failed to save' });
  }
}

export default withSentry(handler);
