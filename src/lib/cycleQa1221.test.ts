import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { computeCyclePhase } from './cycle-phase';
import { periodLateBy, periodTiming, storedCycleLength, periodDaysUntilWithOvulation } from './periodLate';
import { cycleQuestion } from './chatSuggestions';
import { knownLifeStage } from './lifeStage';
import { buildPersonalContextBlock, allowedCycleLine } from '../../api/_lib/chat-context';
import { getCurrentCycleDay, getPredictionMessage } from '@/hooks/useCyclePrediction';
import { computeCyclePrediction, type CyclePrediction, type PeriodRecord } from '../../api/_lib/cycle-prediction';

// QA 2026-12-21, period / cycle tracking (docs/qa-2026-12-21-cycle.md).

const tz = process.env.TZ;
afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });
afterEach(() => { vi.useRealTimers(); });

describe('AI chat cycle phase (computeCyclePhase)', () => {
  it('a period that has not come on its predicted day is late, not "currently menstruating"', () => {
    // Last start 1 Dec, 28-day cycle: due 29 Dec. On 31 Dec (cycle day 31)
    // the % wrap made it cycle day 3 and told the AI she is menstruating.
    const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 31, 12).getTime(), { lifeStage: 'menstrual-cycle' });
    expect(r).not.toBeNull();
    expect(r!.phase).toBe('late');
    expect(r!.daysSinceLastPeriod).toBe(30);
    expect(r!.daysToNextPeriod).toBe(0);
    expect(r!.summary).not.toMatch(/menstruating/i);
    expect(r!.summary).toMatch(/cycle day 31/i);
    expect(r!.summary).toMatch(/2 days ago/);
  });

  describe('counts local calendar days (Zurich)', () => {
    beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('at 00:30 on 15 Dec a period that started 1 Dec is cycle day 15, not 14', () => {
      const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 15, 0, 30).getTime());
      expect(r!.daysSinceLastPeriod).toBe(14);
      expect(r!.summary).toMatch(/Cycle day 15 of ~28/);
    });
  });

  describe('counts local calendar days (New York)', () => {
    beforeAll(() => { process.env.TZ = 'America/New_York'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('at 21:00 on 14 Dec it is still cycle day 14, not 15', () => {
      const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 28 }], new Date(2026, 11, 14, 21, 0).getTime());
      expect(r!.daysSinceLastPeriod).toBe(13);
    });
  });
});

describe('calendar cycle day (getCurrentCycleDay)', () => {
  it('keeps counting past the predicted day instead of wrapping to day 3', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 31, 9));
    expect(getCurrentCycleDay(new Date(2026, 11, 1))).toBe(31);
  });

  it('never wraps (the calendar says "No period logged" past 14 days late)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 1, 15, 9)); // 76 days after 1 Dec
    expect(getCurrentCycleDay(new Date(2026, 11, 1))).toBe(77);
  });

  it('a start in the future gives 0', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 9));
    expect(getCurrentCycleDay(new Date(2026, 11, 3))).toBe(0);
  });

  describe('across the spring DST change (Zurich)', () => {
    beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
    afterAll(() => { process.env.TZ = 'UTC'; });
    it('turns over at local midnight', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2027, 2, 30, 0, 30)); // DST began 28 Mar
      expect(getCurrentCycleDay(new Date(2027, 2, 20))).toBe(11);
    });
  });
});

describe('one rule for "late" (periodTiming)', () => {
  it('a period moved later by this cycle\'s ovulation is not late while that day is ahead', () => {
    const now = new Date(2026, 11, 31, 9); // 2 days past 1 Dec + 28
    expect(periodTiming('2026-12-01', 28, now)?.lateBy).toBe(2);
    expect(periodTiming('2026-12-01', 28, now, new Date(2027, 0, 3))?.lateBy).toBe(0);
    // Once that day has passed, lateness counts from it (re-review item 2).
    expect(periodTiming('2026-12-01', 28, now, new Date(2026, 11, 30))?.lateBy).toBe(1);
  });
  it('past 14 days late is stale, not late', () => {
    expect(periodTiming('2026-12-01', 28, new Date(2027, 0, 13))).toEqual({ daysSince: 43, lateBy: 0, stale: true, daysUntil: -15 });
    expect(periodTiming('2026-12-01', 28, new Date(2027, 0, 12))).toEqual({ daysSince: 42, lateBy: 14, stale: false, daysUntil: -14 });
  });
  it('AI chat, calendar and Home read the same stored length', () => {
    expect(storedCycleLength(32)).toBe(32);
    expect(storedCycleLength(null)).toBe(28);
    const r = computeCyclePhase([{ period_start_date: '2026-12-01', cycle_length: 32 }], new Date(2027, 0, 4, 9).getTime(), { lifeStage: 'menstrual-cycle' });
    expect(r?.phase).toBe('late');
    expect(periodLateBy('2026-12-01', storedCycleLength(32), new Date(2027, 0, 4, 9))).toBe(2);
  });
  it('Home counts to the ovulation-based day instead of "late"', () => {
    const now = new Date(2026, 11, 31, 9);
    expect(periodDaysUntilWithOvulation(-2, { ovulationBasedStart: new Date(2027, 0, 3) }, now)).toBe(3);
    expect(periodDaysUntilWithOvulation(-2, { ovulationBasedStart: null }, now)).toBe(-2);
    expect(periodDaysUntilWithOvulation(null, null, now)).toBeNull();
    expect(periodDaysUntilWithOvulation(-2, { ovulationBasedStart: new Date(2026, 11, 30) }, now)).toBe(-1);
  });
  it('the prediction flags a period worked out from this cycle\'s LH surge', () => {
    // 28-day cycles; this cycle (started 1 Dec) had its first positive LH on 25 Dec (late ovulation, 26 Dec).
    const p = computeCyclePrediction({
      periodRecords: [{ period_start_date: '2026-12-01', period_end_date: '2026-12-05', cycle_length: 28 }],
      daySignals: { '2026-12-25': { date: '2026-12-25', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: 'LH test: positive' } },
    }, new Date(2026, 11, 31, 9));
    expect(p.periodFromOvulation).toBe(true);
    expect(p.predictedPeriodStart.getTime()).toBe(new Date(2027, 0, 9).getTime());
    expect(periodTiming('2026-12-01', 28, new Date(2026, 11, 31, 9), p.predictedPeriodStart)?.lateBy).toBe(0);
  });
});

describe('AI chat suggestion when late', () => {
  it('asks what could cause a late period', () => {
    expect(cycleQuestion('late', 'menstrual-cycle')).toBe('My period is late — what could cause it?');
    expect(cycleQuestion('no-recent-period', 'menstrual-cycle')).toBeNull();
  });
});

describe('period late on the calendar page (periodLateBy)', () => {
  it('counts days past last start + average cycle', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 31, 9))).toBe(2);
  });
  it('0 before or on the due day', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 29, 23))).toBe(0);
    expect(periodLateBy('2026-12-01', 28, new Date(2026, 11, 10))).toBe(0);
  });
  it('0 once the log is stale (beyond 14 days, as Home)', () => {
    expect(periodLateBy('2026-12-01', 28, new Date(2027, 0, 20))).toBe(0);
  });
  it('0 without data', () => {
    expect(periodLateBy(null, 28, new Date())).toBe(0);
    expect(periodLateBy('not a date', 28, new Date())).toBe(0);
    expect(periodLateBy('2026-12-01', 0, new Date())).toBe(0);
  });
  it('the prediction itself has rolled on, so the late card cannot use it', () => {
    // Why TodayStatusCard needs periodLateBy: predictedPeriodStart is moved a
    // whole cycle ahead once the due day has passed.
    const p = computeCyclePrediction({
      periodRecords: [{ period_start_date: '2026-12-01', period_end_date: '2026-12-05', cycle_length: 28 }],
      daySignals: {},
    }, new Date(2026, 11, 31, 9));
    expect(p.predictedPeriodStart.getTime()).toBe(new Date(2027, 0, 26).getTime());
  });
});

const rec = (start: string): PeriodRecord => ({ period_start_date: start, period_end_date: null, cycle_length: 28 });
function starts(first: string, gaps: number[]): PeriodRecord[] {
  const [y, m, d] = first.split('-').map(Number);
  const out = [rec(first)];
  let t = new Date(y, m - 1, d);
  for (const g of gaps) {
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + g);
    out.push(rec(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`));
  }
  return out;
}
const ctx = (o: Record<string, unknown> = {}) => ({
  age: null, labs: {}, tshOutOfRange: null, highFsh: null, menopausalFsh: null,
  pcosLhFshPattern: null, highProlactin: null, highTestosterone: null, ...o,
});

describe('prediction window (false certainty)', () => {
  // SD ≈ 4.1 days: [24, 26, 32, 34].
  const VARIABLE = starts('2026-07-01', [24, 26, 32, 34]);
  const NOW = new Date(2026, 10, 20, 9);

  it('at 40+ the window is not narrower than the same cycles give at 35', () => {
    const at35 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 35 }) }, NOW);
    const at45 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 45 }) }, NOW);
    expect(at35.confidenceWindow).toBe(5);
    // The perimenopause note promises "a wider window than for younger users".
    expect(at45.riskFactors.some(r => /wider window/.test(r))).toBe(true);
    expect(at45.confidenceWindow).toBeGreaterThan(at35.confidenceWindow);
    expect(at45.isRegular).toBe(true); // still not labelled irregular
  });

  it('a window widened by labs (PCOS pattern) is shown as a range, not one date', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-08-01', [28, 28, 28]), daySignals: {}, healthContext: ctx({ pcosLhFshPattern: true }) }, NOW);
    expect(p.isRegular).toBe(true);
    expect(p.confidenceWindow).toBe(3);
    expect(getPredictionMessage(p)).toMatch(/^Expected \d+(?: \w+)?-\d+ \w+$/);
  });

  it('several left-out cycles are counted, not called "one"', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 10, 28, 28]), daySignals: {} }, NOW);
    expect(p.excludedCycles).toBe(2);
    expect(p.anomalyMessage).toMatch(/2 gaps between your period starts were left out/);
    expect(p.anomalyMessage).not.toMatch(/One of your cycles/);
  });

  // Medical review 2026-12-21 (B2): both can be real, not just a logging slip.
  it('a gap over 60 days is not called a logging mistake: cycles can stretch this long in the 40s', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 28, 28]), daySignals: {}, healthContext: ctx({ age: 44 }) }, NOW);
    expect(p.anomalyMessage).toMatch(/^One gap between your period starts was left out/);
    expect(p.anomalyMessage).toMatch(/can be a missed log, but cycles can genuinely stretch this long in your 40s/);
    expect(p.anomalyMessage).not.toMatch(/bleeding between periods/);
    expect(p.anomalyMessage).not.toMatch(/logged incorrectly|logged twice/);
  });

  it('under 40 (or age unknown) a real gap over 60 days is worth mentioning to the doctor, no "40s"', () => {
    for (const age of [32, null]) {
      const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 28, 28]), daySignals: {}, healthContext: ctx({ age }) }, NOW);
      expect(p.anomalyMessage).toMatch(/A gap over 60 days can be a missed log; if it was real, a gap this long is worth mentioning to your doctor\./);
      expect(p.anomalyMessage).not.toMatch(/40s/);
    }
    const p55 = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 70, 28, 28]), daySignals: {}, healthContext: ctx({ age: 55 }) }, NOW);
    expect(p55.anomalyMessage).toMatch(/stretch this long as menopause approaches/);
  });

  it('bleeding under 18 days apart: may be a double entry, otherwise worth mentioning to the doctor', () => {
    const p = computeCyclePrediction({ periodRecords: starts('2026-01-01', [28, 10, 28, 28]), daySignals: {} }, NOW);
    expect(p.anomalyMessage).toMatch(/bleeding between periods is worth mentioning to your doctor/);
    expect(p.anomalyMessage).not.toMatch(/in your 40s/);
  });

  it('the 40+ note says "in your 40s", no age label', () => {
    const p = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 44 }) }, NOW);
    expect(p.riskFactors).toContain('In your 40s cycles often vary more, so the prediction allows a wider window than for younger users.');
    const p52 = computeCyclePrediction({ periodRecords: VARIABLE, daySignals: {}, healthContext: ctx({ age: 52 }) }, NOW);
    expect(p52.riskFactors.some(r => r.startsWith('From your 40s on'))).toBe(true);
  });
});

// keep the type import used
export type _P = CyclePrediction;

// Re-review blocker (2026-12-21): "late" / "no period logged" only in the
// cycle stages, client and server, and nothing after 90 days.
describe('AI chat late lines by stage', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m, d, 9).getTime();
  const p = [{ period_start_date: '2026-12-01', cycle_length: 28 }];
  it('late (2 days): menstrual-cycle and conception only', () => {
    for (const st of ['menstrual-cycle', 'conception']) expect(computeCyclePhase(p, at(2026, 11, 31), { lifeStage: st })?.phase).toBe('late');
    for (const st of ['menopause', 'contraception', 'ivf', 'pre-menstrual', 'post-menopause', null]) {
      expect(computeCyclePhase(p, at(2026, 11, 31), { lifeStage: st })).toBeNull();
    }
  });
  it('no period logged (43 days): cycle stages only', () => {
    expect(computeCyclePhase(p, at(2027, 0, 13), { lifeStage: 'menstrual-cycle' })?.phase).toBe('no-recent-period');
    for (const st of ['menopause', 'contraception', 'ivf', null]) expect(computeCyclePhase(p, at(2027, 0, 13), { lifeStage: st })).toBeNull();
  });
  it('nothing at all after 90 days, even in the cycle stages', () => {
    expect(computeCyclePhase(p, at(2027, 1, 27), { lifeStage: 'menstrual-cycle' })?.phase).toBe('no-recent-period'); // 88 days
    expect(computeCyclePhase(p, at(2027, 2, 2), { lifeStage: 'menstrual-cycle' })).toBeNull(); // 91 days
  });
  it('an on-time phase is still sent in other stages (unchanged)', () => {
    expect(computeCyclePhase(p, at(2026, 11, 10), { lifeStage: 'contraception' })?.phase).toBe('follicular');
  });
  it('a period this cycle\'s ovulation moved later is not "late" for the AI either', () => {
    const r = computeCyclePhase(p, at(2026, 11, 31), { lifeStage: 'menstrual-cycle', ovulationBasedStart: new Date(2027, 0, 3) });
    expect(r?.phase).not.toBe('late');
    expect(r?.daysToNextPeriod).toBe(3);
    const r2 = computeCyclePhase(p, at(2026, 11, 31), { lifeStage: 'menstrual-cycle', ovulationBasedStart: new Date(2026, 11, 30) });
    expect(r2?.phase).toBe('late');
    expect(r2?.summary).toMatch(/predicted 1 day ago/);
  });
});

describe('server gate for late lines (chat-context)', () => {
  const late = 'Cycle day 31; next period was predicted 2 days ago (~28-day cycle) and has not been logged yet';
  const stale = 'No period logged for 43 days (stored cycle ~28 days); she may be late or may have stopped logging';
  const block = (line: string, stage: string | null) => buildPersonalContextBlock({ cyclePhase: line }, stage);
  it('sends them in the cycle stages (and their old aliases)', () => {
    for (const st of ['menstrual-cycle', 'conception', 'ttc', 'regular-cycle']) {
      expect(block(late, st)).toContain(late);
      expect(block(stale, st)).toContain(stale);
    }
  });
  it('drops them in every other stage and when the stage is unknown', () => {
    for (const st of ['menopause', 'perimenopause', 'contraception', 'ivf', null]) {
      expect(block(late, st)).toBe('');
      expect(block(stale, st)).toBe('');
    }
  });
  it('drops "no period logged" from 90 days', () => {
    expect(block('No period logged for 90 days (stored cycle ~28 days); x', 'menstrual-cycle')).toBe('');
    expect(allowedCycleLine('No period logged for 89 days (stored cycle ~28 days)', 'menstrual-cycle')).toBe(true);
  });
  it('ordinary phase lines pass as before', () => {
    expect(block('Cycle day 9 of ~28, follicular phase, next period predicted in ~20 days', 'contraception')).toContain('follicular');
  });
});

// Final re-check fix 1: the ovulation-based due date stays for the whole
// late window, so the late count runs on one day at a time.
describe('ovulationBasedStart (CyclePrediction)', () => {
  // 28-day cycle started 1 Dec; first positive LH 25 Dec → ovulation 26 Dec → period due 9 Jan.
  const recs = [{ period_start_date: '2026-12-01', period_end_date: '2026-12-05', cycle_length: 28 }];
  const sig = { '2026-12-25': { date: '2026-12-25', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: 'LH test: positive' } };
  const lateOn = (d: Date) => {
    const p = computeCyclePrediction({ periodRecords: recs, daySignals: sig }, d);
    return { p, late: periodTiming('2026-12-01', 28, d, p.ovulationBasedStart)?.lateBy, until: periodDaysUntilWithOvulation(-99, p, d) };
  };
  it('late by 1, 2, 3 ... days counted from 9 Jan, no jump to the stored rule (which would say 12, 13 ...)', () => {
    expect(lateOn(new Date(2027, 0, 10, 9)).late).toBe(1);
    const day2 = lateOn(new Date(2027, 0, 11, 9));
    expect(day2.p.periodFromOvulation).toBe(false); // the calendar's "Next period" has rolled on
    expect(day2.p.ovulationBasedStart?.getTime()).toBe(new Date(2027, 0, 9).getTime());
    expect(day2.late).toBe(2);
    expect(day2.until).toBe(-2);
    expect(lateOn(new Date(2027, 0, 23, 9)).late).toBe(14);
  });
  it('before the ovulation-based day it is "due in N days", never "late" by the stored rule', () => {
    const r = lateOn(new Date(2027, 0, 8, 9)); // stored rule: 11 days late
    expect(r.late).toBe(0);
    expect(r.until).toBe(1);
  });
  it('kept past 14 days late; the lateness rule turns it into "No period logged"', () => {
    const r = lateOn(new Date(2027, 0, 24, 9));
    expect(r.p.ovulationBasedStart?.getTime()).toBe(new Date(2027, 0, 9).getTime());
    expect(periodTiming('2026-12-01', 28, new Date(2027, 0, 24, 9), r.p.ovulationBasedStart)).toMatchObject({ lateBy: 0, stale: true });
  });

  it('early ovulation (due day 25 vs stored 28): days 39-41 run 14 late -> stale -> stale, never back to "12 late"', () => {
    // First positive LH 10 Dec (cycle day 10) -> ovulation 11 Dec -> due 25 Dec (cycle day 25).
    const early = { '2026-12-10': { date: '2026-12-10', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: 'LH test: positive' } };
    const at = (d: Date) => {
      const p = computeCyclePrediction({ periodRecords: recs, daySignals: early }, d);
      return periodTiming('2026-12-01', 28, d, p.ovulationBasedStart);
    };
    expect(at(new Date(2027, 0, 8, 9))).toMatchObject({ daysSince: 38, lateBy: 14, stale: false }); // cycle day 39
    expect(at(new Date(2027, 0, 9, 9))).toMatchObject({ daysSince: 39, lateBy: 0, stale: true });  // day 40
    expect(at(new Date(2027, 0, 10, 9))).toMatchObject({ daysSince: 40, lateBy: 0, stale: true }); // day 41
  });
  it('the calendar\'s next period is unchanged (rolls on as before)', () => {
    const r = lateOn(new Date(2027, 0, 11, 9));
    expect(r.p.predictedPeriodStart.getTime()).toBe(new Date(2027, 0, 26).getTime());
  });
});

describe('known stages only (AI chat)', () => {
  it('unknown stage is null, aliases map', () => {
    expect(knownLifeStage('ttc')).toBe('conception');
    expect(knownLifeStage('menopause')).toBe('menopause');
    expect(knownLifeStage('something-else')).toBeNull();
    expect(knownLifeStage(null)).toBeNull();
  });
});

describe('server 90-day cap on the late line', () => {
  it('drops "Cycle day N" late lines from 90 days since the last start', () => {
    expect(allowedCycleLine('Cycle day 91; next period was predicted 1 day ago (~90-day cycle) and has not been logged yet', 'menstrual-cycle')).toBe(false);
    expect(allowedCycleLine('Cycle day 90; next period was predicted 2 days ago (~87-day cycle) and has not been logged yet', 'menstrual-cycle')).toBe(true);
  });
});
