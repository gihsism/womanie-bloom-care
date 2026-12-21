// QA 2026-12-21 (postpartum + baby tracker): pure-function findings.
// Findings and sources: docs/qa-2026-12-21-postpartum.md.
import { describe, it, expect } from 'vitest';
import { lochiaAlerts, lochiaStripDays, type LochiaEntry } from './lochiaPattern';
import { RED_FLAGS } from './postpartumRecovery';
import { moodCheckEveryDays } from './postnatalCheck';
import { todayItems } from './todayItems';

const BIRTH = new Date(2026, 10, 1); // 1 Nov 2026
const dayN = (n: number) => new Date(BIRTH.getFullYear(), BIRTH.getMonth(), BIRTH.getDate() + n);
const e = (n: number, level: LochiaEntry['level']): LochiaEntry => ({ date: dayN(n), level });

describe('#3 lochia alerts read recent days, not the last entries ever logged', () => {
  it('red logged only in the first week does not say "still bright red past week 2" on day 30', () => {
    const entries = [0, 1, 2, 3, 4, 5].map(n => e(n, 'heavy-red'));
    expect(lochiaAlerts(entries, dayN(30), BIRTH).persistentRed).toBe(false);
  });
  it('red on most of the last 7 days past week 2 still flags', () => {
    const entries = [15, 16, 17, 18, 19, 20].map(n => e(n, 'light-red'));
    expect(lochiaAlerts(entries, dayN(20), BIRTH).persistentRed).toBe(true);
  });
  it('a re-bleed from three weeks ago does not flag today', () => {
    const entries = [...[3, 4, 5, 6].map(n => e(n, 'pink-brown')), e(7, 'heavy-red')];
    expect(lochiaAlerts(entries, dayN(30), BIRTH).reBleed).toBe(false);
  });
  it('a re-bleed in the last days still flags', () => {
    const entries = [...[23, 24, 25, 26].map(n => e(n, 'yellow-clear')), e(28, 'heavy-red')];
    expect(lochiaAlerts(entries, dayN(29), BIRTH).reBleed).toBe(true);
  });
});

describe('#4 lochia strip reaches today while the card is shown', () => {
  it('day 45 shows 46 cells (birth day = day 0 ... today)', () => {
    expect(lochiaStripDays(45)).toBe(46);
  });
  it('first week: one cell per day so far', () => {
    expect(lochiaStripDays(0)).toBe(1);
    expect(lochiaStripDays(6)).toBe(7);
  });
});

describe('#6 recovery red flags follow NICE NG194 1.2.4 on headache', () => {
  it('a persistent headache is a warning sign, not only a sudden one', () => {
    expect(RED_FLAGS.find(f => f.id === 'headache')?.label).toMatch(/persistent/i);
  });
});

describe('#7 Home mood-check nudge follows the stage page: every 2 weeks to week 12, then monthly', () => {
  const NOW = new Date(2026, 11, 21, 9, 0);
  const ago = (d: number) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - d);
  const ids = (s: Parameters<typeof todayItems>[1]) => todayItems('postpartum', { now: NOW, ...s }).map(i => i.id);
  it('shared rule', () => {
    expect(moodCheckEveryDays(4)).toBe(14);
    expect(moodCheckEveryDays(12)).toBe(14);
    expect(moodCheckEveryDays(13)).toBe(30);
    expect(moodCheckEveryDays(null)).toBe(14);
  });
  it('week 16, last check 20 days ago: no nudge yet (stage page waits 30 days)', () => {
    expect(ids({ lastMoodCheck: ago(20), postpartumWeeks: 16 })).toEqual([]);
    expect(ids({ lastMoodCheck: ago(30), postpartumWeeks: 16 })).toEqual(['mood-check']);
  });
  it('week 8: every 2 weeks as before', () => {
    expect(ids({ lastMoodCheck: ago(14), postpartumWeeks: 8 })).toEqual(['mood-check']);
  });
  it('the label says monthly after week 12', () => {
    expect(todayItems('postpartum', { now: NOW, lastMoodCheck: ago(30), postpartumWeeks: 16 })[0].label).toBe('Mood check due (monthly)');
  });
});
