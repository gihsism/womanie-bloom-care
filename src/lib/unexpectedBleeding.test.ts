import { describe, expect, it } from 'vitest';
import { afterSexNoteParts, parseAfterSex, summariseUnexpected, unexpectedQuestions } from './unexpectedBleeding';

const starts = ['2026-11-01', '2026-10-04'];
const TODAY = '2026-12-07';

describe('unexpectedBleeding', () => {
  it('round-trips the after-sex tick', () => {
    expect(parseAfterSex(['Flow: spotting', ...afterSexNoteParts(true)].join('. '))).toBe(true);
    expect(afterSexNoteParts(false)).toEqual([]);
  });

  it('period days, the day before and premenstrual spotting are not "between periods"', () => {
    const u = summariseUnexpected([
      { signal_date: '2026-11-01', notes: 'Flow: heavy' },
      { signal_date: '2026-10-31', notes: 'Flow: spotting' },
      { signal_date: '2026-10-29', notes: 'Flow: spotting' }, // 3 days before
      { signal_date: '2026-11-09', notes: 'Flow: light' }, // day 9
    ], starts, TODAY);
    expect(u.betweenEpisodes).toEqual([]);
    expect(u.raise).toBe(false);
  });

  it('groups bleeding between periods into episodes and suggests a doctor after two', () => {
    const one = summariseUnexpected([
      { signal_date: '2026-10-18', notes: 'Flow: spotting' },
      { signal_date: '2026-10-19', notes: null, discharge: 'spotting' },
    ], starts, TODAY);
    expect(one.betweenEpisodes).toEqual([{ from: '2026-10-18', to: '2026-10-19', days: 2 }]);
    expect(one.raise).toBe(false);
    const two = summariseUnexpected([
      { signal_date: '2026-10-18', notes: 'Flow: spotting' },
      { signal_date: '2026-11-16', notes: 'Flow: light' },
    ], starts, TODAY);
    expect(two.betweenEpisodes.map(e => e.from)).toEqual(['2026-11-16', '2026-10-18']);
    expect(two.raise).toBe(true);
  });

  it('any bleeding after sex suggests a doctor; older than 6 months is ignored', () => {
    const u = summariseUnexpected([
      { signal_date: '2026-11-20', notes: 'Bleeding after sex' },
      { signal_date: '2026-04-01', notes: 'Bleeding after sex' },
    ], starts, TODAY);
    expect(u.afterSexDays).toEqual(['2026-11-20']);
    expect(u.raise).toBe(true);
    expect(unexpectedQuestions(u).map(q => q.id)).toEqual(['bleed:after-sex', 'bleed:screening']);
    expect(unexpectedQuestions(u)[0].text).toContain('once');
  });

  it('without any logged period nothing counts as between periods', () => {
    expect(summariseUnexpected([{ signal_date: '2026-11-20', notes: 'Flow: light' }], [], TODAY).betweenEpisodes).toEqual([]);
  });
});
