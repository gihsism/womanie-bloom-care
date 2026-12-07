import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import { cervicalDueForHome, cervicalState, parseTests, type CervicalTest } from './cervicalScreening';
import { testForAge } from './cervicalScreeningText';

const T = (date: string, result: CervicalTest['result'] = 'normal', followUp: string | null = null): CervicalTest => ({ date, test: 'pap', result, followUp });
const NOW = new Date(2026, 11, 7);

describe('cervicalScreening', () => {
  it('normal result: due 3 years later', () => {
    const s = cervicalState([T('2024-01-10')], 32, NOW);
    expect(s.kind).toBe('scheduled');
    if (s.kind === 'scheduled') { expect(format(s.due, 'yyyy-MM-dd')).toBe('2027-01-10'); expect(s.status).toBe('due-soon'); }
    const old = cervicalState([T('2023-01-10')], 32, NOW);
    expect(old.kind === 'scheduled' && old.status).toBe('overdue');
  });
  it('abnormal result: asks for the date the gynaecologist gave, then follows it', () => {
    expect(cervicalState([T('2026-06-01', 'abnormal')], 35, NOW).kind).toBe('follow-up-unknown');
    const s = cervicalState([T('2026-06-01', 'abnormal', '2026-12-20')], 35, NOW);
    expect(s.kind === 'scheduled' && s.byDoctor && s.days).toBe(13);
  });
  it('before 21 no routine screening; after 70 with normal results it usually stops', () => {
    expect(cervicalState([], 19, NOW).kind).toBe('too-young');
    expect(cervicalState([T('2025-01-01')], 72, NOW).kind).toBe('past-70');
    expect(cervicalState([T('2025-01-01', 'abnormal', '2027-01-01')], 72, NOW).kind).toBe('scheduled');
  });
  it('Home row only when due within 30 days or overdue, in its stages, never without a logged test', () => {
    expect(cervicalDueForHome([T('2023-01-10')], 32, 'menstrual-cycle', NOW)).toEqual({ label: 'Cervical screening is due again: time to book', overdue: true });
    expect(cervicalDueForHome([T('2024-01-10')], 32, 'menstrual-cycle', NOW)).toBeNull(); // 34 days away
    expect(cervicalDueForHome([T('2023-01-10')], 32, 'pregnancy', NOW)).toBeNull();
    expect(cervicalDueForHome([], 32, 'menstrual-cycle', NOW)).toBeNull();
  });
  it('parses junk safely and sorts oldest first', () => {
    expect(parseTests([T('2025-01-01'), { date: 'x' }, null, T('2020-02-02')]).map(t => t.date)).toEqual(['2020-02-02', '2025-01-01']);
    expect(parseTests('junk')).toEqual([]);
  });
  it('names the test for her age', () => {
    expect(testForAge(25)).toContain('Pap smear');
    expect(testForAge(40)).toContain('HPV test');
  });
});
