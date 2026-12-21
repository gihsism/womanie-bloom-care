import { describe, it, expect, vi } from 'vitest';
import { saveCycleLength, cycleSettingsSaveOutcome, type CycleLengthDb } from './cycleSettings';

// QA 2026-12-21: a failed Cycle Settings save said "Settings saved".
const dbReturning = (result: { error: unknown } | Error): CycleLengthDb & { calls: unknown[] } => {
  const calls: unknown[] = [];
  return {
    calls,
    from: (t) => ({
      update: (v) => ({
        eq: (c1, v1) => ({
          eq: (c2, v2) => {
            calls.push([t, v, c1, v1, c2, v2]);
            return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
          },
        }),
      }),
    }),
  };
};

describe('saveCycleLength', () => {
  it('true when the row was updated', async () => {
    const db = dbReturning({ error: null });
    expect(await saveCycleLength(db, 'u1', '2026-12-01', 30)).toBe(true);
    expect(db.calls[0]).toEqual(['period_tracking', { cycle_length: 30 }, 'user_id', 'u1', 'period_start_date', '2026-12-01']);
  });

  it('false when the client returns { error } (it does not throw)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await saveCycleLength(dbReturning({ error: { message: 'offline' } }), 'u1', '2026-12-01', 30)).toBe(false);
  });

  it('false when the request throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await saveCycleLength(dbReturning(new Error('network')), 'u1', '2026-12-01', 30)).toBe(false);
  });
});

describe('cycleSettingsSaveOutcome', () => {
  it('a failed save is not applied and says "Could not save"', () => {
    const o = cycleSettingsSaveOutcome(false, 30, 5);
    expect(o.apply).toBe(false);
    expect(o.toast.title).toBe('Could not save');
  });
  it('a saved one is applied', () => {
    expect(cycleSettingsSaveOutcome(true, 30, 5)).toEqual({ apply: true, toast: { title: 'Settings saved', description: 'Cycle: 30 days, Period: 5 days' } });
  });
});
