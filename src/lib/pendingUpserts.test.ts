import { describe, it, expect } from 'vitest';
import {
  dropUpsert, flushUpserts, isNetworkFailure, MAX_REJECTIONS, pendingEntry, pendingRow, queueUpsert, readUpserts, upsertQueueKey,
  type PendingUpsert,
} from './pendingUpserts';

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    m,
  };
}
const day = (d: string) => ({ key: `daily_health_signals:${d}`, table: 'daily_health_signals', row: { signal_date: d, mood: ['calm'] }, onConflict: 'user_id,signal_date' });

describe('offline upsert queue', () => {
  it('keeps one entry per key; the later save of the same day wins', () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-11-27'));
    queueUpsert(s, 'u1', { ...day('2026-11-27'), row: { signal_date: '2026-11-27', mood: ['tired'] } });
    queueUpsert(s, 'u1', day('2026-11-26'));
    expect(readUpserts(s, 'u1')).toHaveLength(2);
    expect(pendingRow(s, 'u1', 'daily_health_signals:2026-11-27')).toEqual({ signal_date: '2026-11-27', mood: ['tired'] });
    // Per account: another user on the same phone sees nothing.
    expect(readUpserts(s, 'u2')).toEqual([]);
  });

  it('a corrupt stored value reads as an empty queue', () => {
    const s = memStore();
    s.setItem(upsertQueueKey('u1'), '{nope');
    expect(readUpserts(s, 'u1')).toEqual([]);
  });

  it('sends everything when back online and clears the queue', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-11-26'));
    queueUpsert(s, 'u1', day('2026-11-27'));
    const sent: string[] = [];
    const r = await flushUpserts(s, 'u1', async e => { sent.push(e.key); return 'ok'; });
    expect(r).toEqual({ sent: 2, left: 0 });
    expect(sent).toEqual(['daily_health_signals:2026-11-26', 'daily_health_signals:2026-11-27']);
    expect(s.m.size).toBe(0);
  });

  it('stops at the first network failure and keeps the rest untouched', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-11-26'));
    queueUpsert(s, 'u1', day('2026-11-27'));
    let calls = 0;
    const r = await flushUpserts(s, 'u1', async () => { calls++; return 'network'; });
    expect(calls).toBe(1);
    expect(r.left).toBe(2);
    expect(readUpserts(s, 'u1').every(e => e.attempts === 0)).toBe(true);
  });

  it('a row the server keeps refusing is dropped after MAX_REJECTIONS tries', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-11-27'));
    for (let i = 0; i < MAX_REJECTIONS - 1; i++) {
      await flushUpserts(s, 'u1', async () => 'rejected');
      expect(readUpserts(s, 'u1')).toHaveLength(1);
    }
    await flushUpserts(s, 'u1', async () => 'rejected');
    expect(readUpserts(s, 'u1')).toHaveLength(0);
  });

  it('a save made while the queue was being sent is not lost', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-11-27'), new Date('2026-11-27T08:00:00Z'));
    await flushUpserts(s, 'u1', async (e: PendingUpsert) => {
      // She saves the same day again while the old copy is in flight.
      queueUpsert(s, 'u1', { ...e, row: { signal_date: '2026-11-27', mood: ['happy'] } }, new Date('2026-11-27T08:00:05Z'));
      return 'ok';
    });
    expect(pendingRow(s, 'u1', 'daily_health_signals:2026-11-27')).toEqual({ signal_date: '2026-11-27', mood: ['happy'] });
  });

  it('isNetworkFailure: offline or a thrown fetch error, never a server refusal', () => {
    expect(isNetworkFailure(new TypeError('Failed to fetch'), true)).toBe(true);
    expect(isNetworkFailure({ error: 'Invalid request.' }, false)).toBe(true);
    expect(isNetworkFailure({ error: 'Invalid request.' }, true)).toBe(false);
  });
});

describe('merge base of a queued day log (QA 2026-12-22 lost updates)', () => {
  it('a second offline save of the same day keeps the base from before the first', () => {
    const s = memStore();
    queueUpsert(s, 'u1', { ...day('2026-12-22'), base: { mood: null, notes: 'Pill: on-time' } });
    queueUpsert(s, 'u1', { ...day('2026-12-22'), row: { signal_date: '2026-12-22', mood: ['sad'] }, base: { mood: ['calm'] } });
    const e = pendingEntry(s, 'u1', 'daily_health_signals:2026-12-22');
    expect(e?.row.mood).toEqual(['sad']);
    expect(e?.base).toEqual({ mood: null, notes: 'Pill: on-time' });
  });

  it('a null base (the form showed an empty day) is kept as null', () => {
    const s = memStore();
    queueUpsert(s, 'u1', { ...day('2026-12-22'), base: null });
    queueUpsert(s, 'u1', { ...day('2026-12-22'), base: { mood: ['x'] } });
    expect(pendingEntry(s, 'u1', 'daily_health_signals:2026-12-22')?.base).toBeNull();
  });

  it('dropUpsert takes only that day off the queue (saved online meanwhile)', () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-12-21'));
    queueUpsert(s, 'u1', day('2026-12-22'));
    dropUpsert(s, 'u1', 'daily_health_signals:2026-12-22');
    expect(readUpserts(s, 'u1').map(e => e.key)).toEqual(['daily_health_signals:2026-12-21']);
  });
});

describe('flush while the form saves the same day online (review F3)', () => {
  it('an entry taken off during a failed send is not put back', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-12-22'));
    const r = await flushUpserts(s, 'u1', async () => {
      // The form saved today online meanwhile and dropped the entry; then this send fails.
      dropUpsert(s, 'u1', 'daily_health_signals:2026-12-22');
      return 'network';
    });
    expect(r.left).toBe(0);
    expect(readUpserts(s, 'u1')).toHaveLength(0);
  });

  it('an entry replaced during the send (a newer offline save) keeps the newer one', async () => {
    const s = memStore();
    queueUpsert(s, 'u1', day('2026-12-22'), new Date('2026-12-22T08:00:00Z'));
    await flushUpserts(s, 'u1', async () => {
      queueUpsert(s, 'u1', { ...day('2026-12-22'), row: { signal_date: '2026-12-22', mood: ['sad'] } }, new Date('2026-12-22T08:01:00Z'));
      return 'network';
    });
    const q = readUpserts(s, 'u1');
    expect(q).toHaveLength(1);
    expect(q[0].row.mood).toEqual(['sad']);
  });
});
