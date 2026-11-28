import { describe, it, expect } from 'vitest';
import { periodStartFromFlow, PERIOD_START_GAP_DAYS } from './periodFromFlow';

// Home's "Period N days late? Log it if it started" opens today's log.
// Ticking a flow there used to save only a note: no period was logged,
// so the late row and card stayed and the prediction never moved.

const today = '2026-11-28';

describe('periodStartFromFlow', () => {
  it('starts a period today when she logs flow and none is logged yet', () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'medium', today, latest: null })).toEqual({ start: today, cycleLength: 28 });
  });

  it('starts a new period when the last one began a cycle ago, keeping its cycle length', () => {
    expect(periodStartFromFlow({ mode: 'conception', flow: 'light', today, latest: { period_start_date: '2026-10-20', period_end_date: '2026-10-24', cycle_length: 33 } }))
      .toEqual({ start: today, cycleLength: 33 });
  });

  it('does nothing while the current period is still running (day 2 of it)', () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'heavy', today, latest: { period_start_date: '2026-11-27', period_end_date: null, cycle_length: 28 } })).toBeNull();
  });

  it(`does nothing within ${PERIOD_START_GAP_DAYS} days of the last start`, () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'light', today, latest: { period_start_date: '2026-11-14', period_end_date: '2026-11-18', cycle_length: 28 } })).toBeNull();
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'light', today, latest: { period_start_date: '2026-11-13', period_end_date: '2026-11-18', cycle_length: 28 } })).not.toBeNull();
  });

  it('spotting or no flow never starts a period', () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'spotting', today, latest: null })).toBeNull();
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'none', today, latest: null })).toBeNull();
  });

  it('only in the cycle stages (not contraception, where bleeding on the pill is not a cycle)', () => {
    expect(periodStartFromFlow({ mode: 'contraception', flow: 'medium', today, latest: null })).toBeNull();
    expect(periodStartFromFlow({ mode: 'pregnancy', flow: 'medium', today, latest: null })).toBeNull();
  });

  it('a stored ISO timestamp for the last start is read as its calendar day', () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'medium', today, latest: { period_start_date: '2026-11-27T00:00:00.000Z', period_end_date: null, cycle_length: null } })).toBeNull();
  });

  it('an unusable stored cycle length falls back to 28', () => {
    expect(periodStartFromFlow({ mode: 'menstrual-cycle', flow: 'medium', today, latest: { period_start_date: '2026-10-01', period_end_date: null, cycle_length: 0 } }))
      .toEqual({ start: today, cycleLength: 28 });
  });
});
