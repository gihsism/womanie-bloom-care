import { describe, it, expect } from 'vitest';
import { addDays } from 'date-fns';
import { todayItems, MOOD_BIRTH_DATE_NOTE, STAGE_PAGE } from './todayItems';
import { moodCheckEveryDays, moodCheckWindowOver, MOOD_CHECK_LAST_WEEK } from './postnatalCheck';

// Postpartum mood check to 12 months after the birth (NICE CG192, decision
// 2026-12-22): monthly from week 13 until week 52, nothing from week 53.
const NOW = new Date(2026, 11, 22, 9, 0);
const birthWeeksAgo = (w: number) => addDays(NOW, -7 * w);
const mood = (weeks: number, lastDaysAgo: number | null) => todayItems('postpartum', {
  now: NOW,
  postpartumBirth: birthWeeksAgo(weeks),
  postpartumWeeks: weeks,
  lastMoodCheck: lastDaysAgo === null ? null : addDays(NOW, -lastDaysAgo),
}).find(i => i.id === 'mood-check');

describe('postpartum mood check runs to 12 months after the birth', () => {
  it('the shared window ends after week 52, monthly throughout', () => {
    expect(MOOD_CHECK_LAST_WEEK).toBe(52);
    for (const w of [27, 40, 52]) {
      expect(moodCheckWindowOver(w)).toBe(false);
      expect(moodCheckEveryDays(w)).toBe(30);
    }
    expect(moodCheckWindowOver(53)).toBe(true);
  });

  it.each([27, 40, 52])('week %i: monthly row when the last check was 30 days ago', (w) => {
    expect(mood(w, 30)?.label).toBe('Mood check due (monthly)');
    expect(mood(w, 29)).toBeUndefined();
  });

  it.each([27, 40, 52])('week %i: never checked since the birth -> take the check', (w) => {
    expect(mood(w, null)).toEqual({ id: 'mood-check', label: 'Take the 2-minute mood check', target: `${STAGE_PAGE}#mood-check` });
  });

  it('week 53: no mood row at all', () => {
    expect(mood(53, 60)).toBeUndefined();
    expect(mood(53, null)).toBeUndefined();
  });
});

describe('postpartum mood check with the birth date unknown', () => {
  it('a pregnancy EPDS on file does not count: the prompt shows with the birth-date note', () => {
    const row = todayItems('postpartum', { now: NOW, postpartumBirth: null, postpartumWeeks: null, lastMoodCheck: addDays(NOW, -3) })
      .find(i => i.id === 'mood-check');
    expect(row).toEqual({
      id: 'mood-check', label: 'Take the 2-minute mood check', target: `${STAGE_PAGE}#mood-check`,
      note: "Add your baby's birth date for better timing",
    });
    expect(MOOD_BIRTH_DATE_NOTE).toBe("Add your baby's birth date for better timing");
  });

  it('never checked: same prompt and note; not loaded yet: nothing', () => {
    const row = todayItems('postpartum', { now: NOW, lastMoodCheck: null, postpartumBirth: null, postpartumWeeks: null }).find(i => i.id === 'mood-check');
    expect(row?.note).toBe(MOOD_BIRTH_DATE_NOTE);
    expect(todayItems('postpartum', { now: NOW, lastMoodCheck: undefined, postpartumBirth: null, postpartumWeeks: null }).find(i => i.id === 'mood-check')).toBeUndefined();
  });

  it('birth read not answered yet (birth and weeks undefined): no mood row, whatever is on file', () => {
    for (const lastMoodCheck of [null, addDays(NOW, -3), addDays(NOW, -60)]) {
      expect(todayItems('postpartum', { now: NOW, lastMoodCheck }).find(i => i.id === 'mood-check')).toBeUndefined();
    }
  });

  it('pregnancy and a known birth date carry no note', () => {
    expect(todayItems('pregnancy', { now: NOW, lastMoodCheck: null }).find(i => i.id === 'mood-check')?.note).toBeUndefined();
    expect(mood(20, null)?.note).toBeUndefined();
  });
});
