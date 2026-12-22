import { describe, it, expect, vi, beforeEach } from 'vitest';

let read: { data: unknown; error: unknown } = { data: null, error: null };
let save: { status: number } | 'offline' = { status: 200 };
// Saves go to POST /api/me/day-log as a merge (lib/dayLog.ts), never an upsert.
const upserts: Array<Record<string, unknown>> = [];
const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
globalThis.fetch = vi.fn(async (url: string, init?: { body?: string }) => {
  const body = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
  posts.push({ url, body });
  if (save === 'offline') throw new TypeError('Failed to fetch');
  const next = body.next as Record<string, unknown>;
  return new Response(JSON.stringify({ row: next, created: false, changed: true }), { status: save.status });
}) as unknown as typeof fetch;

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq']) q[k] = () => q;
      q.maybeSingle = async () => read;
      q.upsert = async (row: Record<string, unknown>) => { upserts.push(row); return save; };
      return q;
    },
  },
}));

import { updateDayNotes, DayNotesError } from './dayNotes';

describe('updateDayNotes (pill tick, ovulation test, temperature)', () => {
  beforeEach(() => {
    read = { data: null, error: null };
    save = { status: 200 };
    upserts.length = 0;
    posts.length = 0;
  });

  it('keeps the day\'s other entries and adds the new one', async () => {
    read = { data: { notes: 'OPK: positive. Sleep: 7h' }, error: null };
    const saved = await updateDayNotes('u1', '2026-12-10', n => `${n}. Pill: taken`);
    expect(saved).toBe('OPK: positive. Sleep: 7h. Pill: taken');
    // Sent as a merge: what this card read (base) and what it wants (next).
    expect(posts).toEqual([{ url: '/api/me/day-log', body: {
      day: '2026-12-10', base: { notes: 'OPK: positive. Sleep: 7h' }, next: { notes: 'OPK: positive. Sleep: 7h. Pill: taken' },
    } }]);
    expect(upserts).toHaveLength(0);
  });

  it('a failed read never overwrites the day: nothing is saved and it throws', async () => {
    read = { data: null, error: { error: 'Server error' } };
    await expect(updateDayNotes('u1', '2026-12-10', () => 'Pill: taken')).rejects.toBeInstanceOf(DayNotesError);
    expect(posts).toHaveLength(0);
  });

  it('a save the server refuses throws, so the card cannot say "Logged!"', async () => {
    save = { status: 500 };
    await expect(updateDayNotes('u1', '2026-12-10', () => 'Pill: taken')).rejects.toThrow(/Could not save/);
    save = 'offline';
    await expect(updateDayNotes('u1', '2026-12-10', () => 'Pill: taken')).rejects.toThrow(/Could not save/);
  });

  it('works on a day with nothing logged yet', async () => {
    let seen: string | null | undefined;
    const saved = await updateDayNotes('u1', '2026-12-10', n => { seen = n; return 'Pill: taken'; });
    expect(seen).toBeNull();
    expect(saved).toBe('Pill: taken');
    expect(posts).toHaveLength(1);
    expect(posts[0].body.base).toEqual({ notes: null });
  });
});
