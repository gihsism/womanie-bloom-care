import { describe, it, expect } from 'vitest';
import { questionsToBringCount, UNSCHEDULED_VISIT_ID, MAX_QUESTIONS } from './visitQuestions';

// Home's visit rows say how many of her own questions wait for the visit:
// the same list Visits shows under "Questions to bring", suggestions left out.

const NOW = Date.parse('2026-12-21T09:00:00Z');
const iso = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
const q = (text: string, asked = false, id = `own:${text}`) => ({ id, text, asked });
const row = (appointment_id: string, list: unknown[]) => ({ appointment_id, questions: JSON.stringify(list) });

const next = { id: 7, scheduled_at: iso(5), status: 'scheduled', duration: 30 };
const later = { id: 8, scheduled_at: iso(48), status: 'scheduled', duration: 30 };
const past = { id: 3, scheduled_at: iso(-72), status: 'completed', duration: 30 };
const cancelled = { id: 4, scheduled_at: iso(-24), status: 'cancelled', duration: 30 };
const visits = [past, cancelled, next, later];

describe('questionsToBringCount', () => {
  it('counts the questions on the visit\'s saved list not ticked as asked', () => {
    const rows = [row('7', [q('Is my TSH ok?'), q('Iron?', true), q('HRT?')])];
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(2);
    expect(questionsToBringCount(rows, visits, 7, NOW)).toBe(2);
  });

  it('is 0 when every saved question is ticked, even if unscheduled ones exist (they were moved on save)', () => {
    const rows = [row('7', [q('Iron?', true)]), row(UNSCHEDULED_VISIT_ID, [q('Old one')])];
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(0);
  });

  it('next visit without a saved list: her unscheduled questions plus the unasked ones of earlier visits, no duplicates', () => {
    const rows = [
      row(UNSCHEDULED_VISIT_ID, [q('Should we discuss HRT?'), q('Done already', true)]),
      row('3', [q('Is my ferritin ok?'), q('Asked', true)]),
      row('4', [q('should we discuss HRT?'), q('Smear due?')]),
    ];
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(3);
  });

  it('a later visit without a list gets no count: those questions belong to the next visit', () => {
    const rows = [row(UNSCHEDULED_VISIT_ID, [q('Should we discuss HRT?')])];
    expect(questionsToBringCount(rows, visits, '8', NOW)).toBe(0);
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(1);
  });

  it('a later visit with its own saved list is counted', () => {
    const rows = [row('8', [q('A'), q('B')])];
    expect(questionsToBringCount(rows, visits, '8', NOW)).toBe(2);
  });

  it('0 with no visit, no rows or junk in the stored list', () => {
    expect(questionsToBringCount([], visits, null, NOW)).toBe(0);
    expect(questionsToBringCount([], visits, '7', NOW)).toBe(0);
    expect(questionsToBringCount([{ appointment_id: '7', questions: 'not json' }], visits, '7', NOW)).toBe(0);
  });
});

describe('questionsToBringCount: device ticks and the card limit (unsaved list)', () => {
  it('leaves out questions ticked on the device, by the card id (own: q.id, carried: earlier:<id>)', () => {
    const rows = [
      row(UNSCHEDULED_VISIT_ID, [q('Should we discuss HRT?', false, 'own:1'), q('Smear due?', false, 'own:2')]),
      row('3', [q('Is my ferritin ok?', false, 'f1')]),
    ];
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(3);
    expect(questionsToBringCount(rows, visits, '7', NOW, { 'own:1': true, 'earlier:f1': true })).toBe(1);
    expect(questionsToBringCount(rows, visits, '7', NOW, { f1: true, 'own:2': false })).toBe(3);
  });

  it('device ticks do not touch a saved list (its own ticks count)', () => {
    const rows = [row('7', [q('A', false, 'own:1')])];
    expect(questionsToBringCount(rows, visits, '7', NOW, { 'own:1': true })).toBe(1);
  });

  it('counts at most MAX_QUESTIONS, as the card shows', () => {
    const many = Array.from({ length: 20 }, (_, i) => q(`Mine ${i}`, false, `own:${i}`));
    const carried = Array.from({ length: 5 }, (_, i) => q(`Old ${i}`, false, `o${i}`));
    const rows = [row(UNSCHEDULED_VISIT_ID, many), row('3', carried)];
    expect(questionsToBringCount(rows, visits, '7', NOW)).toBe(MAX_QUESTIONS);
  });
});
