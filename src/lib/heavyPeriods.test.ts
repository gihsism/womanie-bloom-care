import { describe, expect, it } from 'vitest';
import { bleedingNoteParts, bleedingQuestions, parseBleeding, summariseBleeding } from './heavyPeriods';

const flow = (d: string, extra = '') => ({ signal_date: d, notes: `Flow: medium${extra}` });

describe('heavyPeriods', () => {
  it('round-trips the two ticks', () => {
    const notes = ['Flow: heavy', ...bleedingNoteParts(true, true)].join('. ');
    expect(parseBleeding(notes)).toEqual({ soaked: true, clots: true, bleeding: true });
    expect(bleedingNoteParts(false, false)).toEqual([]);
    expect(parseBleeding('Flow: spotting').bleeding).toBe(false);
  });

  it('counts bleeding days and signs per period', () => {
    const s = summariseBleeding([
      flow('2026-11-01', '. Soaked through in 2h'),
      flow('2026-11-02', '. Clots 2.5cm+'),
      flow('2026-11-03'),
      flow('2026-10-04'), flow('2026-10-05'),
    ], ['2026-11-01', '2026-10-04']);
    expect(s.periods).toEqual([
      { start: '2026-11-01', bleedingDays: 3, soakedDays: 1, clotDays: 1, signs: ['soaking through within 2 hours', 'clots of 2.5 cm or more'] },
      { start: '2026-10-04', bleedingDays: 2, soakedDays: 0, clotDays: 0, signs: [] },
    ]);
    expect(s.heavyPeriods).toBe(1);
    expect(s.raise).toBe(false);
  });

  it('a period longer than 7 bleeding days is a sign; two such periods suggest a conversation', () => {
    const days = (start: number, n: number, month: string) =>
      Array.from({ length: n }, (_, i) => flow(`2026-${month}-${String(start + i).padStart(2, '0')}`));
    const s = summariseBleeding([...days(1, 8, '11'), ...days(4, 9, '10')], ['2026-11-01', '2026-10-04']);
    expect(s.periods.map(p => p.signs)).toEqual([['bleeding for 8 days'], ['bleeding for 9 days']]);
    expect(s.raise).toBe(true);
    const q = bleedingQuestions(s);
    expect(q[0].text).toBe('I logged bleeding for more than 7 days in each of my last 2 periods. Could my periods be heavy, and what could be causing it?');
    expect(q.map(x => x.id)).toEqual(['bleeding:signs', 'bleeding:iron', 'bleeding:options']);
  });

  it('a period window stops where the next period starts', () => {
    const s = summariseBleeding([flow('2026-11-10'), flow('2026-11-11')], ['2026-11-11', '2026-11-01']);
    expect(s.periods.map(p => [p.start, p.bleedingDays])).toEqual([['2026-11-11', 2]]);
  });

  it('no signs: no questions', () => {
    expect(bleedingQuestions(summariseBleeding([flow('2026-11-01')], ['2026-11-01']))).toEqual([]);
  });
});
