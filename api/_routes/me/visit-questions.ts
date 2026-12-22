import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { appendVisitQuestions, neonVisitQuestionsStore, parseAppendRequest } from '../../_lib/visit-questions-append.js';

// Adds questions to one of her "Questions to bring" lists without losing
// any to a save from another tab or device (api/_lib/visit-questions-append.ts).
//
//   POST /api/me/visit-questions
//        { appointmentId, items: [{ id?, text, asked? }], seed?, saveSeed?, moveIds?, sameId? }
//     -> { list, added, changed, full, created }
//
// The row is always the session user's own (user_id = session id, never
// from the body), as /api/db scopes visit_questions by user_id.

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const body = parseAppendRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Invalid request' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await appendVisitQuestions(neonVisitQuestionsStore(sql), user.id, body);
    if (!r.ok) return res.status(409).json({ error: 'Busy, try again' });
    const { ok: _ok, ...out } = r;
    return res.status(200).json(out);
  } catch (error) {
    console.error('me/visit-questions error:', error);
    return res.status(500).json({ error: 'Failed to save' });
  }
}

export default withSentry(handler);
