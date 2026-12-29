import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// From the scheduler route to the web-push library: a timed reminder is held
// for a phone that is off only until its window ends, not the default 6 hours.
const { sendNotification, query } = vi.hoisted(() => ({ sendNotification: vi.fn(async () => ({})), query: vi.fn() }));
vi.mock('web-push', () => ({ default: { sendNotification } }));
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
import handler from '../_routes/push/send-due';
import { DEFAULT_TTL_SECONDS, sendPush } from './push-send';

const SECRET = 'a-long-enough-cron-secret';
const device = { id: 's1', user_id: 'A', endpoint: 'https://push.example/A', p256dh: 'k', auth: 'a', timezone: 'Europe/Zurich', prefs: null };
const ttlOf = () => (sendNotification.mock.calls as unknown as Array<[unknown, string, { TTL: number }]>).map(c => c[2].TTL);

beforeEach(() => {
  sendNotification.mockClear();
  vi.useFakeTimers({ now: new Date('2026-11-26T07:10:00Z') }); // 08:10 in Zurich
  for (const [k, v] of Object.entries({ CRON_SECRET: SECRET, VAPID_PUBLIC_KEY: 'p', VAPID_PRIVATE_KEY: 'k', VAPID_SUBJECT: 'mailto:a@example.com', DATABASE_URL: 'x' })) vi.stubEnv(k, v);
  query.mockImplementation(async (text: string) => {
    if (text.startsWith('SELECT id, user_id, endpoint')) return [device];
    if (text.includes('FROM medications')) return [{ id: 'm1', user_id: 'A', reminder_times: ['08:00'] }];
    if (text.startsWith('INSERT INTO push_sent_log')) return [{ key: 'k' }];
    return [];
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('how long a push is held', () => {
  it('a medicine reminder: the rest of its 2 hours', async () => {
    let code = 0; // (the Sentry wrapper replaces res.status, so no spy here)
    const res = { setHeader: () => res, status: (c: number) => { code = c; return res; }, json: () => res };
    await handler({ method: 'GET', headers: { authorization: `Bearer ${SECRET}` } } as unknown as VercelRequest, res as unknown as VercelResponse);
    expect(code).toBe(200);
    expect(ttlOf()).toEqual([110 * 60]);
    // Doses are read 36 hours back: after midnight, yesterday's count too.
    const read = query.mock.calls.find(([q]) => String(q).includes("kind = 'med_dose'"))!;
    expect(Date.now() - Date.parse(read[1][1])).toBe(36 * 3_600_000);
  });

  it('everything else: 6 hours', async () => {
    await sendPush({ publicKey: 'p', privateKey: 'k', subject: 'mailto:a@example.com' }, device, { title: 't', body: 'b', url: '/', tag: 'x' });
    expect(ttlOf()).toEqual([DEFAULT_TTL_SECONDS]);
  });
});
