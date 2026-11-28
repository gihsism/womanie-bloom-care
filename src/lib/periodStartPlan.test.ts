import { describe, it, expect } from 'vitest';
import { planPeriodStart, canStartPeriodOn } from './periodStartPlan';

// Calendar -> "My period started" on a day.

const rec = (start: string, end: string | null) => ({ period_start_date: start, period_end_date: end });

describe('planPeriodStart', () => {
  it('a new latest period stays open until she says it ended', () => {
    expect(planPeriodStart({ date: '2026-11-28', records: [rec('2026-10-30', '2026-11-03')], periodLength: 5 }))
      .toEqual({ end: null, close: [] });
  });

  it('a period added in the past (a month she forgot) gets its usual length, so it is not "active" for months', () => {
    expect(planPeriodStart({ date: '2026-08-01', records: [rec('2026-11-01', '2026-11-05'), rec('2026-10-04', '2026-10-08')], periodLength: 5 }))
      .toEqual({ end: '2026-08-05', close: [] });
  });

  it('a past period never runs into the next logged one', () => {
    expect(planPeriodStart({ date: '2026-10-01', records: [rec('2026-10-04', null)], periodLength: 5 }))
      .toEqual({ end: '2026-10-03', close: [] });
  });

  it('a forgotten open period is closed at its usual length when the next one starts', () => {
    expect(planPeriodStart({ date: '2026-11-28', records: [rec('2026-10-25', null)], periodLength: 5 }))
      .toEqual({ end: null, close: [{ start: '2026-10-25', end: '2026-10-29' }] });
  });

  it('ISO timestamps are read as their calendar day', () => {
    expect(planPeriodStart({ date: '2026-11-28', records: [rec('2026-10-25T00:00:00.000Z', null)], periodLength: 4 }))
      .toEqual({ end: null, close: [{ start: '2026-10-25', end: '2026-10-28' }] });
  });
});

describe('canStartPeriodOn', () => {
  it('any day when no period is open', () => {
    expect(canStartPeriodOn('2026-11-28', null)).toBe(true);
  });
  it('not during the open period, but again a cycle after it began (she forgot to end it)', () => {
    expect(canStartPeriodOn('2026-11-03', '2026-11-01')).toBe(false);
    expect(canStartPeriodOn('2026-11-15', '2026-11-01')).toBe(false);
    expect(canStartPeriodOn('2026-11-16', '2026-11-01')).toBe(true);
  });
  it('an earlier month she forgot to log', () => {
    expect(canStartPeriodOn('2026-09-20', '2026-11-01')).toBe(true);
    expect(canStartPeriodOn('2026-10-25', '2026-11-01')).toBe(false);
  });
});
