import { describe, it, expect, vi, beforeEach } from 'vitest';

let read: { data: unknown; error: unknown } = { data: null, error: null };
let save: { error: unknown } = { error: null };
const upserts: Array<Record<string, unknown>> = [];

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
    save = { error: null };
    upserts.length = 0;
  });

  it('keeps the day\'s other entries and adds the new one', async () => {
    read = { data: { notes: 'OPK: positive. Sleep: 7h' }, error: null };
    const saved = await updateDayNotes('u1', '2026-12-10', n => `${n}. Pill: taken`);
    expect(saved).toBe('OPK: positive. Sleep: 7h. Pill: taken');
    expect(upserts).toEqual([{ user_id: 'u1', signal_date: '2026-12-10', notes: 'OPK: positive. Sleep: 7h. Pill: taken' }]);
  });

  it('a failed read never overwrites the day: nothing is saved and it throws', async () => {
    read = { data: null, error: { error: 'Server error' } };
    await expect(updateDayNotes('u1', '2026-12-10', () => 'Pill: taken')).rejects.toBeInstanceOf(DayNotesError);
    expect(upserts).toHaveLength(0);
  });

  it('a save the server refuses throws, so the card cannot say "Logged!"', async () => {
    save = { error: { error: 'Server error' } };
    await expect(updateDayNotes('u1', '2026-12-10', () => 'Pill: taken')).rejects.toThrow(/Could not save/);
  });

  it('works on a day with nothing logged yet', async () => {
    let seen: string | null | undefined;
    const saved = await updateDayNotes('u1', '2026-12-10', n => { seen = n; return 'Pill: taken'; });
    expect(seen).toBeNull();
    expect(saved).toBe('Pill: taken');
    expect(upserts).toHaveLength(1);
  });
});
