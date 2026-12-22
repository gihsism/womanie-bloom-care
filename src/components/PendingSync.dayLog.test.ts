import { describe, it, expect, vi, beforeEach } from 'vitest';

// The offline queue sends a day's log as a merge (POST /api/me/day-log).
// A 401/409/429/5xx answer may work next time: kept, not counted as a refusal (review F1).
vi.mock('@/integrations/db/client', () => ({ db: { from: () => ({ upsert: async () => ({ error: null }) }) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

import { sendPendingUpsert } from './PendingSync';
import type { PendingUpsert } from '@/lib/pendingUpserts';

let status = 200;
const bodies: unknown[] = [];
beforeEach(() => {
  status = 200;
  bodies.length = 0;
  globalThis.fetch = vi.fn(async (_u: string, init?: { body?: string }) => {
    bodies.push(JSON.parse(init?.body ?? '{}'));
    return new Response(JSON.stringify(status === 200 ? { row: {} } : { error: 'x' }), { status });
  }) as unknown as typeof fetch;
});

const entry = (base?: Record<string, unknown> | null): PendingUpsert => ({
  key: 'daily_health_signals:2026-12-22', table: 'daily_health_signals', onConflict: 'user_id,signal_date',
  row: { user_id: 'u1', signal_date: '2026-12-22', mood: ['sad'], notes: 'Sleep: 7h' },
  queuedAt: '2026-12-22T08:00:00Z', attempts: 0, ...(base === undefined ? {} : { base }),
});

describe('sending a queued day log', () => {
  it('sends a merge with its base, never user_id', async () => {
    expect(await sendPendingUpsert(entry({ notes: 'Pill: on-time' }))).toBe('ok');
    expect(bodies[0]).toEqual({ day: '2026-12-22', base: { notes: 'Pill: on-time' }, next: { mood: ['sad'], notes: 'Sleep: 7h' } });
  });

  it('an entry from an older version (no base) is sent as additions only (base null)', async () => {
    await sendPendingUpsert(entry());
    expect((bodies[0] as { base: unknown }).base).toBeNull();
  });

  it.each([401, 409, 429, 500, 503])('%i is kept for later', async (st) => {
    status = st;
    expect(await sendPendingUpsert(entry(null))).toBe('network');
  });

  it('400 is a refusal', async () => {
    status = 400;
    expect(await sendPendingUpsert(entry(null))).toBe('rejected');
  });
});
