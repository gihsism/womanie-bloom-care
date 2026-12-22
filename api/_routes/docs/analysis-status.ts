import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { errSummary } from '../../_lib/log-safe.js';

// Which of her not-yet-analyzed documents had their last analysis run fail
// (audit #20 follow-up). /api/analyze-document stores a short reason code in
// pending_jobs.last_error when a run fails; Health Records asks here while a
// card says "Analyzing…" so a fast failure shows at once as "Analysis failed ·
// tap to retry" instead of waiting for the 3-minute stalled state.
//
// Only the owner's own documents, only ones still without an analysis (a doc
// that has one keeps showing it), and only a fixed set of reason codes: any
// other stored text (e.g. the self-heal's "Max retry attempts reached") is sent
// as 'error', so no raw error text ever reaches the client.

const REASONS = new Set(['unreadable', 'busy', 'limit', 'error']);

export function reasonCode(lastError: unknown): string {
  return typeof lastError === 'string' && REASONS.has(lastError) ? lastError : 'error';
}

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const rows = await sql.query(
      `SELECT j.document_id, j.last_error
         FROM pending_jobs j
         JOIN health_documents h ON h.id = j.document_id
        WHERE j.user_id = $1
          AND h.user_id = $1
          AND j.last_error IS NOT NULL
          AND h.ai_summary IS NULL
        LIMIT 100`,
      [user.id],
    );
    const failures = rows.map(r => ({
      documentId: r.document_id as string,
      reason: reasonCode(r.last_error),
    }));
    return res.status(200).json({ failures });
  } catch (error) {
    console.error('analysis-status error:', errSummary(error));
    return res.status(500).json({ error: 'Internal error' });
  }
}

export default withSentry(handler);
