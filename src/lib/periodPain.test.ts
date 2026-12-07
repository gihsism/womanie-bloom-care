import { describe, expect, it } from 'vitest';
import { mergePainQuestions, painNoteParts, painQuestions, parsePain, summarisePeriodPain } from './periodPain';

describe('parsePain / painNoteParts', () => {
  it('round-trips a score and the limited tick', () => {
    const notes = ['Flow: heavy', ...painNoteParts('8', true), 'felt awful'].join('. ');
    expect(parsePain(notes)).toEqual({ score: 8, limited: true });
  });
  it('keeps 0 as a logged "no pain"', () => {
    expect(painNoteParts('0', false)).toEqual(['Pain: 0/10']);
    expect(parsePain('Pain: 0/10').score).toBe(0);
  });
  it('ignores empty and out-of-range values', () => {
    expect(painNoteParts('', false)).toEqual([]);
    expect(painNoteParts('11', false)).toEqual([]);
    expect(parsePain('Pain: 12/10').score).toBeNull();
    expect(parsePain(null)).toEqual({ score: null, limited: false });
    expect(parsePain('Back pain all day').score).toBeNull();
  });
});

describe('summarisePeriodPain', () => {
  const starts = ['2026-11-01', '2026-10-04', '2026-09-06'];
  it('groups pain days around each period start (2 days before to day 7)', () => {
    const s = summarisePeriodPain([
      { signal_date: '2026-10-30', notes: 'Pain: 5/10' }, // 2 days before Nov 1
      { signal_date: '2026-11-02', notes: 'Pain: 8/10. Pain limited activities' },
      { signal_date: '2026-10-05', notes: 'Pain: 3/10' },
      { signal_date: '2026-10-20', notes: 'Pain: 6/10' }, // mid-cycle
    ], starts);
    expect(s.periods).toEqual([
      { start: '2026-11-01', worst: 8, daysLogged: 2, limitedDays: 1 },
      { start: '2026-10-04', worst: 3, daysLogged: 1, limitedDays: 0 },
    ]);
    expect(s.otherPainDays).toBe(1);
    expect(s.severePeriods).toBe(1);
    expect(s.raise).toBe(false);
  });
  it('suggests a doctor after severe pain in 2 of the last 3 periods', () => {
    const s = summarisePeriodPain([
      { signal_date: '2026-11-01', notes: 'Pain: 7/10' },
      { signal_date: '2026-10-05', notes: 'Pain: 9/10' },
    ], starts);
    expect(s.raise).toBe(true);
    expect(painQuestions(s)[0].text).toContain('9/10 in each of my last 2 periods');
  });
  it('suggests a doctor when pain limits her in 2 periods, or on 3+ days outside them', () => {
    expect(summarisePeriodPain([
      { signal_date: '2026-11-01', notes: 'Pain: 4/10. Pain limited activities' },
      { signal_date: '2026-09-07', notes: 'Pain limited activities' },
    ], starts).raise).toBe(true);
    expect(summarisePeriodPain([
      { signal_date: '2026-10-15', notes: 'Pain: 5/10' },
      { signal_date: '2026-10-16', notes: 'Pain: 4/10' },
      { signal_date: '2026-10-18', notes: 'Pain: 6/10' },
    ], starts).raise).toBe(true);
  });
  it('without any period logged, every pain day counts as outside a period', () => {
    const s = summarisePeriodPain([{ signal_date: '2026-11-01', notes: 'Pain: 6/10' }], []);
    expect(s.hasData).toBe(true);
    expect(s.periods).toEqual([]);
    expect(s.otherPainDays).toBe(1);
  });
  it('a pain day with bleeding logged is not "outside your period", even without a period start', () => {
    const s = summarisePeriodPain([{ signal_date: '2026-11-01', notes: 'Flow: heavy. Pain: 6/10' }], []);
    expect(s.otherPainDays).toBe(0);
    expect(s.hasData).toBe(true);
  });
  it('no pain logged: no data', () => {
    expect(summarisePeriodPain([{ signal_date: '2026-11-01', notes: 'Flow: light' }], starts).hasData).toBe(false);
  });
});

describe('mergePainQuestions', () => {
  it('adds new questions, updates the wording of its own ones and keeps ticks', () => {
    const existing = [
      { id: 'own:1', text: 'Mine', asked: false },
      { id: 'pain:severe', text: 'old wording', asked: true },
    ];
    const r = mergePainQuestions(existing, [
      { id: 'pain:severe', text: 'new wording' },
      { id: 'pain:painkillers', text: 'Which painkillers?' },
    ]);
    expect(r.added).toBe(1);
    expect(r.changed).toBe(true);
    expect(r.list).toEqual([
      { id: 'own:1', text: 'Mine', asked: false },
      { id: 'pain:severe', text: 'new wording', asked: true },
      { id: 'pain:painkillers', text: 'Which painkillers?', asked: false },
    ]);
    expect(mergePainQuestions(r.list, [{ id: 'pain:painkillers', text: 'Which painkillers?' }]).changed).toBe(false);
  });
});
