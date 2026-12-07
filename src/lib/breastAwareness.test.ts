import { describe, expect, it } from 'vitest';
import { breastCheckDue, parsePrefs } from './breastAwareness';
import { rankedTodayItems } from './todayItems';

describe('breastAwareness', () => {
  const on = (last: string | null = null) => ({ on: true, last });
  it('off by default: never due', () => {
    expect(breastCheckDue(parsePrefs(null), 'menstrual-cycle', '2026-12-01', '2026-12-07')).toBe(false);
  });
  it('cycle stages: due from cycle day 7 until checked', () => {
    expect(breastCheckDue(on(), 'menstrual-cycle', '2026-12-02', '2026-12-07')).toBe(false); // day 6
    expect(breastCheckDue(on(), 'menstrual-cycle', '2026-12-01', '2026-12-07')).toBe(true); // day 7
    expect(breastCheckDue(on('2026-11-08'), 'menstrual-cycle', '2026-12-01', '2026-12-07')).toBe(true);
    expect(breastCheckDue(on('2026-12-07'), 'menstrual-cycle', '2026-12-01', '2026-12-08')).toBe(false);
  });
  it('never asks twice within 3 weeks', () => {
    expect(breastCheckDue(on('2026-11-25'), 'menstrual-cycle', '2026-12-01', '2026-12-07')).toBe(false);
  });
  it('other stages, or no period: monthly after the last check', () => {
    expect(breastCheckDue(on(), 'menopause', null, '2026-12-07')).toBe(true);
    expect(breastCheckDue(on('2026-11-20'), 'post-menopause', null, '2026-12-07')).toBe(false);
    expect(breastCheckDue(on('2026-11-01'), 'contraception', null, '2026-12-07')).toBe(true);
    expect(breastCheckDue(on(), 'pregnancy', null, '2026-12-07')).toBe(false);
  });
  it('Home shows a nudge row', () => {
    const now = new Date(2026, 11, 7, 10);
    expect(rankedTodayItems('menopause', { now, breastCheck: true }).map(i => i.id)).toContain('breast-check');
  });
});
