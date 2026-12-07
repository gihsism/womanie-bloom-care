import { describe, expect, it } from 'vitest';
import { INTERFERENCE, SYMPTOMS, complete, moodPattern, parseHistory, pmsQuestions, scorePsst, type Answers, type Level } from './pmsCheck';

const all = (l: Level): Answers => Object.fromEntries([...SYMPTOMS, ...INTERFERENCE].map(q => [q.id, l]));

describe('scorePsst (Steiner 2003)', () => {
  it('nothing or mild: no pattern', () => {
    expect(scorePsst(all(0))).toBe('none');
    expect(scorePsst(all(1))).toBe('none');
  });
  it('PMDD pattern needs a severe core item, 4+ moderate/severe items and a severe interference item', () => {
    const a = { ...all(0), s1: 3 as Level, s5: 2 as Level, s9: 2 as Level, s14: 2 as Level, i1: 3 as Level };
    expect(scorePsst(a)).toBe('pmdd');
    expect(scorePsst({ ...a, i1: 2 })).toBe('pms');
    expect(scorePsst({ ...a, s14: 1 })).toBe('none'); // only 3 items moderate or more
  });
  it('moderate PMS needs a moderate core item', () => {
    const a = { ...all(0), s5: 3 as Level, s6: 3 as Level, s9: 3 as Level, s14: 3 as Level, i1: 3 as Level };
    expect(scorePsst(a)).toBe('none'); // no core mood item
    expect(scorePsst({ ...a, s2: 2 })).toBe('pms');
  });
  it('complete() needs all 19 answers', () => {
    expect(complete(all(0))).toBe(true);
    const a = all(0); delete a.i5;
    expect(complete(a)).toBe(false);
  });
});

describe('moodPattern', () => {
  // Two cycles: 1 Oct, 29 Oct, 26 Nov.
  const starts = ['2026-10-01', '2026-10-29', '2026-11-26'];
  const day = (iso: string, mood: string[]) => ({ signal_date: iso, mood });
  const range = (y: number, m: number, from: number, to: number, mood: string[]) =>
    Array.from({ length: to - from + 1 }, (_, i) => day(`${y}-${String(m).padStart(2, '0')}-${String(from + i).padStart(2, '0')}`, mood));
  it('compares the week before the period with cycle days 4-10', () => {
    const signals = [
      ...range(2026, 10, 4, 10, ['calm']), ...range(2026, 10, 22, 28, ['irritable']),
      ...range(2026, 11, 1, 7, ['happy']), ...range(2026, 11, 19, 25, ['sad', 'tired']),
    ];
    const p = moodPattern(signals, starts)!;
    expect(p).toEqual({ cycles: 2, beforePct: 100, afterPct: 0, premenstrual: true });
  });
  it('one cycle, or too few logged days, is not a pattern', () => {
    expect(moodPattern([...range(2026, 10, 4, 10, ['calm']), ...range(2026, 10, 22, 28, ['sad'])], starts)!.premenstrual).toBe(false);
    expect(moodPattern([day('2026-10-05', ['sad'])], starts)).toBeNull();
  });
});

describe('history and questions', () => {
  it('keeps only valid records', () => {
    expect(parseHistory([{ date: '2026-11-01', result: 'pms' }, { date: 1 }, null, { date: 'x', result: 'nope' }])).toEqual([{ date: '2026-11-01', result: 'pms' }]);
    expect(parseHistory('junk')).toEqual([]);
  });
  it('asks neutral questions, naming the screen only when it matched', () => {
    expect(pmsQuestions('none', null).map(q => q.id)).toEqual(['pms:options']);
    expect(pmsQuestions('pmdd', null)[0].text).toContain('matched the pattern of PMDD');
  });
});
