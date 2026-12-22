import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { withSentry } from '../../_lib/sentry.js';
import { FEED_TOKEN_RE, buildCalendarFeed, hashFeedToken, parseCalendarPrefs, type FeedAppointment } from '../../_lib/calendar-feed.js';
import { errSummary } from '../../_lib/log-safe.js';

// The private calendar feed (migration 029), fetched by her calendar app:
//   GET /api/calendar/feed?token=<secret>   -> text/calendar
// (offered as webcal:// for Apple, Google's "add by URL", and a plain https
// link for Outlook and others; see src/components/dashboard/CalendarFeedSettings.tsx).
//
// No session: the calendar app has none. The long random secret in the link
// IS the access; only its SHA-256 is stored, matched here. A wrong, reset or
// turned-off link gets the same 404 as a missing one (nothing to probe).
// Every row read below is filtered by the user id that the hash matched.
// The events and their wording are built by api/_lib/calendar-feed.ts.

function origin(req: VercelRequest): string {
  const configured = (process.env.APP_ORIGIN || process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//.test(configured)) return configured;
  const host = typeof req.headers?.host === 'string' ? req.headers.host : '';
  return /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}` : 'https://womanie.info';
}

function notFound(res: VercelResponse) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.status(404).send('Calendar not found. Get a new link in Womanie: Me -> Calendar.');
}

async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // Never stored by a shared cache; her calendar app may keep it 15 minutes.
  res.setHeader('Cache-Control', 'private, max-age=900');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const raw = req.query?.token;
  const token = typeof raw === 'string' ? raw.replace(/\.ics$/i, '') : '';
  if (!FEED_TOKEN_RE.test(token)) return notFound(res);

  const sql = neon(process.env.DATABASE_URL!);
  let feed: { user_id: string; prefs: unknown } | undefined;
  try {
    const rows = await sql.query(
      'SELECT user_id, prefs FROM calendar_feeds WHERE token_hash = $1 LIMIT 1',
      [hashFeedToken(token)],
    ) as Array<{ user_id: string; prefs: unknown }>;
    feed = rows[0];
  } catch (err) {
    // Before migration 029 is applied there is no feed to find.
    if ((err as { code?: string })?.code !== '42P01') console.error('calendar/feed lookup failed:', errSummary(err));
    return notFound(res);
  }
  if (!feed) return notFound(res);

  const uid = feed.user_id;
  const now = new Date();
  const q = <T,>(text: string, params: unknown[]) => sql.query(text, params) as unknown as Promise<T[]>;
  const signalsSince = new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10);
  try {
    const [profiles, appointments, periods, signals, appData, babies, babyVax] = await Promise.all([
      q('SELECT life_stage, pregnancy_due_date::text AS pregnancy_due_date FROM profiles WHERE id = $1', [uid]) as Promise<Array<{ life_stage: string | null; pregnancy_due_date: string | null }>>,
      q(
        `SELECT a.id::text AS id, a.scheduled_at, a.duration, a.consultation_type, a.status,
                p.full_name AS doctor_name, p.title AS doctor_title,
                to_jsonb(p) ->> 'practice_address' AS practice_address
           FROM appointments a
           LEFT JOIN doctor_profiles p ON p.user_id = a.doctor_id
          WHERE a.patient_id = $1
            AND a.scheduled_at >= now() - interval '90 days'
            AND COALESCE(a.status, 'scheduled') <> 'cancelled'
          ORDER BY a.scheduled_at ASC
          LIMIT 200`,
        [uid],
      ) as Promise<FeedAppointment[]>,
      q(
        `SELECT period_start_date::text AS period_start_date, period_end_date::text AS period_end_date, cycle_length
           FROM period_tracking WHERE user_id = $1 ORDER BY period_start_date DESC`,
        [uid],
      ) as Promise<Array<{ period_start_date: string; period_end_date: string | null; cycle_length: number | null }>>,
      q(
        `SELECT signal_date::text AS signal_date, notes, discharge FROM daily_health_signals
          WHERE user_id = $1 AND signal_date >= $2`,
        [uid, signalsSince],
      ) as Promise<Array<{ signal_date: string; notes: string | null; discharge: string | null }>>,
      // Migration 011; without it the check-up and pill reminders are left out.
      (q(
        `SELECT key, value FROM user_app_data
          WHERE user_id = $1 AND key IN ('screenings', 'preg_vaccinations',
            'contraception:method', 'contraception:packStartDate', 'contraception:pillType')`,
        [uid],
      ) as Promise<Array<{ key: string; value: unknown }>>).catch(() => [] as Array<{ key: string; value: unknown }>),
      (q('SELECT id::text AS id, name, birth_date::text AS birth_date FROM babies WHERE user_id = $1', [uid]) as Promise<Array<{ id: string; name: string | null; birth_date: string | null }>>).catch(() => [] as Array<{ id: string; name: string | null; birth_date: string | null }>),
      (q(
        `SELECT baby_id::text AS baby_id, MAX(occurred_at) AS last_at FROM life_events
          WHERE kind = 'baby_vaccine' AND baby_id IS NOT NULL AND user_id = $1
          GROUP BY baby_id`,
        [uid],
      ) as Promise<Array<{ baby_id: string; last_at: string | Date | null }>>).catch(() => [] as Array<{ baby_id: string; last_at: string | Date | null }>),
    ]);

    const body = buildCalendarFeed({
      userId: uid,
      prefs: parseCalendarPrefs(feed.prefs),
      lifeStage: profiles[0]?.life_stage ?? null,
      now,
      origin: origin(req),
      appointments,
      periods,
      signals,
      appData: Object.fromEntries(appData.map(r => [r.key, r.value])),
      pregnancyDueDate: profiles[0]?.pregnancy_due_date ?? null,
      babies: babies.map(b => ({ ...b, lastVaccineAt: babyVax.find(v => v.baby_id === b.id)?.last_at ?? null })),
    });

    // "Last updated by your calendar" in Me -> Calendar; written at most hourly.
    await (sql.query(
      `UPDATE calendar_feeds SET last_fetched_at = now()
        WHERE user_id = $1 AND (last_fetched_at IS NULL OR last_fetched_at < now() - interval '1 hour')`,
      [uid],
    ) as Promise<unknown>).catch(() => undefined);

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="womanie.ics"');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(body);
  } catch (error) {
    console.error('calendar/feed build failed:', errSummary(error));
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(500).send('Calendar temporarily unavailable.');
  }
}

export default withSentry(handler);
