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

// ---- Medical review round (2026-12-21) -------------------------------------
import { assessCheckin, redFlagWhen } from './postpartumRecovery';

describe('review #8 lochia window edges', () => {
  it('persistent red: an entry 6 days ago counts, 7 days ago does not', () => {
    // Day 20; red on days 14 (6 ago), 15, 16 -> 3 logged days in the window.
    expect(lochiaAlerts([14, 15, 16].map(n => e(n, 'light-red')), dayN(20), BIRTH).persistentRed).toBe(true);
    // Day 13 is 7 days ago: only 2 logged days left -> no alert.
    expect(lochiaAlerts([13, 15, 16].map(n => e(n, 'light-red')), dayN(20), BIRTH).persistentRed).toBe(false);
  });
  it('re-bleed: an entry 9 days ago counts, 10 days ago does not', () => {
    const red = e(23, 'heavy-red');
    expect(lochiaAlerts([...[20, 21, 22].map(n => e(n, 'pink-brown')), red], dayN(29), BIRTH).reBleed).toBe(true);
    expect(lochiaAlerts([...[19, 21, 22].map(n => e(n, 'pink-brown')), red], dayN(29), BIRTH).reBleed).toBe(false);
  });
  it('an entry dated before the birth is ignored', () => {
    const entries = [e(-1, 'yellow-clear'), e(0, 'yellow-clear'), e(1, 'yellow-clear'), e(2, 'heavy-red')];
    expect(lochiaAlerts(entries, dayN(3), BIRTH).reBleed).toBe(false);
  });
  it('the strip is capped at the card\'s last day: day 60 -> 57 cells (day 0 to 56)', () => {
    expect(lochiaStripDays(60)).toBe(57);
  });
});

describe('re-review: postpartum psychosis = call the doctor now (own tier); estrangement = same day', () => {
  const PSYCHOSIS = 'A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. If you cannot reach your doctor, go to a hospital emergency department. If you or your baby may be in danger, call 144.';
  it('is in the weekly check-in with the reviewed text, routed doctor-now', () => {
    expect(RED_FLAGS.find(f => f.id === 'mental-state')?.label).toBe(PSYCHOSIS);
    expect(redFlagWhen('mental-state')).toBe('doctor-now');
    expect(assessCheckin({ answers: {}, redFlags: ['mental-state'] }).urgent).toEqual(['mental-state']);
  });
  it('feeling cut off from the baby is its own same-day box', () => {
    expect(RED_FLAGS.find(f => f.id === 'estranged')?.label).toMatch(/cut off/);
    expect(redFlagWhen('estranged')).toBe('today');
  });
  it('Home: psychosis alone says call your doctor now, not midwife-today; with a now flag it stays 144', () => {
    const NOW = new Date(2026, 11, 21, 9, 0);
    const row = (f: string[]) => todayItems('postpartum', { now: NOW, recoveryRedFlags: f }).find(i => i.id === 'recovery-red-flag')?.label;
    expect(row(['mental-state'])).toBe('Warning sign logged: call your doctor now (144 if danger)');
    expect(row(['mental-state', 'breast'])).toBe('Warning sign logged: call your doctor now (144 if danger)');
    expect(row(['mental-state', 'fever'])).toMatch(/144 now/);
    expect(row(['mental-state'])!.length).toBeLessThanOrEqual(60);
  });
});

describe('review #6 mastitis: same day, not 144', () => {
  it('is in the weekly check-in as a same-day flag with the NICE wording', () => {
    const f = RED_FLAGS.find(x => x.id === 'breast');
    expect(f?.label).toMatch(/getting worse/);
    expect(f?.label).toMatch(/24 hours/);
    expect(f?.label).not.toMatch(/144/);
    expect(redFlagWhen('breast')).toBe('today');
    expect(redFlagWhen('heavy-bleeding')).toBe('now');
  });
  it('Home: only a same-day flag says "call your midwife or doctor today", not 144', () => {
    const NOW = new Date(2026, 11, 21, 9, 0);
    const row = todayItems('postpartum', { now: NOW, recoveryRedFlags: ['breast'] }).find(i => i.id === 'recovery-red-flag');
    expect(row?.label).toBe('You logged a warning sign: call your midwife or doctor today');
    const both = todayItems('postpartum', { now: NOW, recoveryRedFlags: ['breast', 'fever'] }).find(i => i.id === 'recovery-red-flag');
    expect(both?.label).toMatch(/144 now/);
  });
});
