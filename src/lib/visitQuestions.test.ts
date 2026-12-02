import { describe, it, expect } from 'vitest';
import { parseQuestions, fromSuggestions, addQuestion, toggleAsked, removeQuestion, MAX_QUESTIONS, visitDaysAway, unaskedFromEarlierVisits, UNSCHEDULED_VISIT_ID, MAX_CARRIED } from './visitQuestions';

describe('visit questions', () => {
  it('parses stored JSONB, parsed or as a string, and drops junk', () => {
    const rows = [{ id: 'a', text: ' Is my TSH ok? ', asked: true }, { text: '' }, null, { id: 'a', text: 'dup' }, { text: 'No id' }];
    expect(parseQuestions(rows)).toEqual([
      { id: 'a', text: 'Is my TSH ok?', asked: true },
      { id: 'q:No id', text: 'No id', asked: false },
    ]);
    expect(parseQuestions(JSON.stringify(rows))).toHaveLength(2);
    expect(parseQuestions('not json')).toEqual([]);
    expect(parseQuestions(null)).toEqual([]);
  });

  it('saving the suggestions keeps the ticks made before saving', () => {
    expect(fromSuggestions([{ id: 'x', text: 'X?' }, { id: 'y', text: 'Y?' }], { y: true }))
      .toEqual([{ id: 'x', text: 'X?', asked: false }, { id: 'y', text: 'Y?', asked: true }]);
  });

  it('adds her own question, trimmed, without duplicates or past the cap', () => {
    const one = addQuestion([], '  Can I   travel? ', 1);
    expect(one).toEqual([{ id: 'own:1', text: 'Can I travel?', asked: false }]);
    expect(addQuestion(one, 'can i travel?', 2)).toBe(one);
    expect(addQuestion(one, '   ', 2)).toBe(one);
    const full = Array.from({ length: MAX_QUESTIONS }, (_, i) => ({ id: String(i), text: `Q${i}`, asked: false }));
    expect(addQuestion(full, 'One more', 3)).toBe(full);
  });

  it('ticks and removes by id', () => {
    const l = [{ id: 'a', text: 'A', asked: false }, { id: 'b', text: 'B', asked: false }];
    expect(toggleAsked(l, 'b')[1].asked).toBe(true);
    expect(removeQuestion(l, 'a')).toEqual([l[1]]);
  });

  it('counts days to the visit in calendar days', () => {
    const now = new Date(2026, 10, 24, 18, 10); // Tue 18:10
    expect(visitDaysAway(new Date(2026, 10, 24, 19, 0), now)).toBe('today');
    expect(visitDaysAway(new Date(2026, 10, 25, 9, 0), now)).toBe('tomorrow'); // was "0 days away"
    expect(visitDaysAway(new Date(2026, 10, 27, 10, 30), now)).toBe('in 3 days'); // was "2 days away"
  });
});

describe('unasked questions from earlier visits', () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  const visits = [
    { id: 'old', scheduled_at: '2026-10-01T09:00:00Z', status: 'completed' },
    { id: 'recent', scheduled_at: '2026-11-20T09:00:00Z', status: 'scheduled' },
    { id: 'cancelled', scheduled_at: '2026-12-20T09:00:00Z', status: 'cancelled' },
    { id: 'next', scheduled_at: '2026-12-10T09:00:00Z', status: 'scheduled' },
    { id: 'starting', scheduled_at: '2026-12-02T09:50:00Z', status: 'scheduled' },
    { id: 42, scheduled_at: '2026-09-01T09:00:00Z', status: 'completed' },
  ];
  const q = (text: string, asked = false) => ({ id: text, text, asked });

  it('brings back unasked questions of past and cancelled visits, newest visit first, no duplicates', () => {
    const rows = [
      { appointment_id: 'old', questions: [q('Is my iron ok?'), q('Do I need a smear?', true), q('Ask about sleep')] },
      { appointment_id: 'recent', questions: JSON.stringify([q('ask about sleep'), q('HRT options?')]) },
      { appointment_id: 'cancelled', questions: [q('Vitamin D dose?')] },
      { appointment_id: '42', questions: [q('Numeric id visit?')] },
    ];
    expect(unaskedFromEarlierVisits(rows, visits, 'next', now).map(x => x.text))
      .toEqual(['Vitamin D dose?', 'ask about sleep', 'HRT options?', 'Is my iron ok?', 'Numeric id visit?']);
  });

  it('skips the next visit, the unscheduled list, visits still running or unknown', () => {
    const rows = [
      { appointment_id: 'next', questions: [q('A?')] },
      { appointment_id: UNSCHEDULED_VISIT_ID, questions: [q('B?')] },
      { appointment_id: 'starting', questions: [q('C?')] },
      { appointment_id: 'deleted-visit', questions: [q('D?')] },
    ];
    expect(unaskedFromEarlierVisits(rows, visits, 'next', now)).toEqual([]);
  });

  it('gives each carried question its own id and stops at the cap', () => {
    const many = Array.from({ length: 9 }, (_, i) => q(`Q${i}?`));
    const out = unaskedFromEarlierVisits([{ appointment_id: 'old', questions: many }], visits, null, now);
    expect(out).toHaveLength(MAX_CARRIED);
    expect(out[0]).toEqual({ id: 'earlier:Q0?', text: 'Q0?', asked: false });
  });
});
