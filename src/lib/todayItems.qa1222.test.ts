import { describe, it, expect } from 'vitest';
import { NOTHING_TODAY, TODAY_CHECKING, TODAY_LOAD_FAILED, TODAY_PARTLY_LOADED, todayListNote } from './todayItems';
import { todayLoadState, periodDaysUntil } from '@/hooks/useTodaySignals';
import { pillPackDay } from './pillLog';
import { rankedTodayItems } from './todayItems';

// QA 2026-12-22, Home "Today" rows: an empty list is "Nothing needs you
// today" only once every read behind it has answered.

describe('todayListNote', () => {
  it('"Nothing needs you today" only when the reads answered and nothing is due', () => {
    expect(todayListNote(0, 'ready')).toBe(NOTHING_TODAY);
    expect(todayListNote(0, undefined)).toBe(NOTHING_TODAY);
    expect(todayListNote(0, 'loading')).toBe(TODAY_CHECKING);
    expect(todayListNote(0, 'failed')).toBe(TODAY_LOAD_FAILED);
  });
  it('rows shown: a quiet line only when a read failed', () => {
    expect(todayListNote(2, 'ready')).toBeNull();
    expect(todayListNote(2, 'loading')).toBeNull();
    expect(todayListNote(2, 'failed')).toBe(TODAY_PARTLY_LOADED);
  });
  it('none of the three says all is well', () => {
    for (const t of [TODAY_CHECKING, TODAY_LOAD_FAILED, TODAY_PARTLY_LOADED]) expect(t).not.toMatch(/nothing|all good|no .*due/i);
  });
});

describe('todayLoadState', () => {
  const okFor = (mode: string | null) => ({ mode, ok: true });
  it('waits for the reads each stage needs', () => {
    const base = { core: okFor(null), meds: okFor(null), extras: okFor('menopause') };
    expect(todayLoadState('menopause', {})).toBe('loading');
    expect(todayLoadState('menopause', base)).toBe('ready');
    expect(todayLoadState('contraception', { ...base, extras: okFor('contraception') })).toBe('loading');
    expect(todayLoadState('contraception', { ...base, extras: okFor('contraception'), pill: okFor('contraception') })).toBe('ready');
    expect(todayLoadState('ivf', { ...base, extras: okFor('ivf') })).toBe('loading');
    expect(todayLoadState('ivf', { ...base, extras: okFor('ivf'), ivfLog: okFor('ivf') })).toBe('ready');
  });
  it("a stage's answer does not count for the next stage", () => {
    expect(todayLoadState('postpartum', { core: okFor(null), meds: okFor(null), extras: okFor('menopause') })).toBe('loading');
  });
  it('any failed read -> failed', () => {
    expect(todayLoadState('menopause', { core: { mode: null, ok: false }, meds: okFor(null), extras: okFor('menopause') })).toBe('failed');
    expect(todayLoadState('menopause', { core: okFor(null), meds: { mode: null, ok: false } })).toBe('failed');
  });
});

describe('clock-change days (audit check, no change needed)', () => {
  it('period countdown and pack day count calendar days across both 2026 clock changes', () => {
    // Spring forward 29 March, fall back 25 October (Zurich).
    expect(periodDaysUntil({ lastPeriodStart: new Date(2026, 2, 1), cycleLength: 28 } as never, new Date(2026, 2, 29, 0, 30))).toBe(0);
    expect(periodDaysUntil({ lastPeriodStart: new Date(2026, 8, 25), cycleLength: 28 } as never, new Date(2026, 9, 26, 23, 30))).toBe(-3);
    expect(pillPackDay('2026-03-28', new Date(2026, 2, 30, 0, 10))).toBe(3);
    expect(pillPackDay('2026-10-24', new Date(2026, 9, 26, 23, 50))).toBe(3);
  });
  it('the late row stops after 14 days late, and a stale log gives no "soon" row', () => {
    const now = new Date(2026, 11, 22, 9);
    const ids = (pd: number) => rankedTodayItems('menstrual-cycle', { now, periodDaysUntil: pd }).map(r => r.id);
    expect(ids(-14)).toContain('period-late');
    expect(ids(-15)).not.toContain('period-late');
    expect(ids(-15)).not.toContain('period-soon');
  });
});
