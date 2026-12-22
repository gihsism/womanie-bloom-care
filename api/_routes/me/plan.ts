import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { neonPlanStore, parsePlanRequest, savePlan } from '../../_lib/plan-merge.js';
import { errSummary } from '../../_lib/log-safe.js';

// Saves her IVF plan or birth plan: her change is merged into the plan as
// stored, so dates, a trigger time or wishes saved from another tab or
// device are not lost, and a stale tab never moves a newer IVF trigger
// time (api/_lib/plan-merge.ts).
//
//   POST /api/me/plan  { table: 'ivf_plans' | 'birth_plans', base?, value, shared?, baseShared? }
//     -> { plan, shared?, merged, created, triggerKept }
//
// The row is always the session user's own (user_id = session id, never
// from the body), as /api/db scopes both tables by user_id.

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const body = parsePlanRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Invalid request' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await savePlan(neonPlanStore(sql), user.id, body);
    if (!r.ok) return res.status(409).json({ error: 'Busy, try again' });
    const { ok: _ok, ...out } = r;
    return res.status(200).json(out);
  } catch (error) {
    console.error('me/plan error:', errSummary(error));
    return res.status(500).json({ error: 'Failed to save' });
  }
}

export default withSentry(handler);
