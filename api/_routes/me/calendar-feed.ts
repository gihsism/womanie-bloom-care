import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { CALENDAR_PREF_KEYS, DEFAULT_CALENDAR_PREFS, hashFeedToken, newFeedToken, parseCalendarPrefs, type CalendarPrefs } from '../../_lib/calendar-feed.js';
import { errSummary } from '../../_lib/log-safe.js';

// Her calendar feed settings (migration 029), Me -> Calendar.
//
//   GET  /api/me/calendar-feed
//        -> { available, enabled, prefs, created_at, last_fetched_at }
//   POST /api/me/calendar-feed  { action: 'enable' | 'reset' }  (optional prefs)
//        -> { enabled: true, token, prefs }  a NEW secret; any older link stops working.
//           The secret is returned this once and never stored (only its SHA-256).
//   POST { action: 'disable' }            -> the link stops working; her choices are kept.
//   POST { action: 'prefs', prefs: {...} } -> saves which events the feed carries.
//
// Always the session user's own row; the feed itself is
// api/_routes/calendar/feed.ts.

const missingTable = (err: unknown) => (err as { code?: string } | null)?.code === '42P01';

/** Only known keys with boolean values; anything else is a 400. */
function validPrefs(raw: unknown): Partial<CalendarPrefs> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Partial<CalendarPrefs> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(CALENDAR_PREF_KEYS as string[]).includes(k) || typeof v !== 'boolean') return null;
    out[k as keyof CalendarPrefs] = v;
  }
  return out;
}

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const sql = neon(process.env.DATABASE_URL!);

  try {
    const read = async () => {
      const rows = await sql.query(
        `SELECT token_hash IS NOT NULL AS enabled, prefs, created_at, last_fetched_at
           FROM calendar_feeds WHERE user_id = $1`,
        [user.id],
      ) as Array<{ enabled: boolean; prefs: unknown; created_at: string | null; last_fetched_at: string | null }>;
      const r = rows[0];
      return {
        available: true,
        enabled: r?.enabled === true,
        prefs: parseCalendarPrefs(r?.prefs),
        created_at: r?.created_at ?? null,
        last_fetched_at: r?.enabled ? r.last_fetched_at ?? null : null,
      };
    };

    if (req.method === 'GET') return res.status(200).json(await read());

    const { action, prefs } = (req.body ?? {}) as { action?: unknown; prefs?: unknown };
    const given = prefs === undefined ? {} : validPrefs(prefs);
    if (!given) return res.status(400).json({ error: 'Unknown calendar setting' });

    if (action === 'enable' || action === 'reset') {
      const token = newFeedToken();
      const initial = { ...DEFAULT_CALENDAR_PREFS, ...given };
      // A reset keeps her choices; the new hash replaces the old one, so the
      // old link stops working at once.
      const rows = await sql.query(
        `INSERT INTO calendar_feeds (user_id, token_hash, prefs)
              VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (user_id) DO UPDATE
               SET token_hash = EXCLUDED.token_hash,
                   prefs = calendar_feeds.prefs || $4::jsonb,
                   updated_at = now(),
                   last_fetched_at = NULL
         RETURNING prefs`,
        [user.id, hashFeedToken(token), JSON.stringify(initial), JSON.stringify(given)],
      ) as Array<{ prefs: unknown }>;
      return res.status(200).json({ enabled: true, token, prefs: parseCalendarPrefs(rows[0]?.prefs) });
    }

    if (action === 'disable') {
      await sql.query(
        `UPDATE calendar_feeds SET token_hash = NULL, last_fetched_at = NULL, updated_at = now()
          WHERE user_id = $1`,
        [user.id],
      );
      return res.status(200).json(await read());
    }

    if (action === 'prefs') {
      await sql.query(
        `INSERT INTO calendar_feeds (user_id, prefs) VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET prefs = calendar_feeds.prefs || $3::jsonb, updated_at = now()`,
        [user.id, JSON.stringify({ ...DEFAULT_CALENDAR_PREFS, ...given }), JSON.stringify(given)],
      );
      return res.status(200).json(await read());
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    if (missingTable(err)) {
      return req.method === 'GET'
        ? res.status(200).json({ available: false, enabled: false, prefs: DEFAULT_CALENDAR_PREFS, created_at: null, last_fetched_at: null })
        : res.status(503).json({ error: 'not available yet' });
    }
    console.error('me/calendar-feed failed:', errSummary(err));
    return res.status(500).json({ error: 'Could not update your calendar settings' });
  }
}

export default withSentry(handler);
