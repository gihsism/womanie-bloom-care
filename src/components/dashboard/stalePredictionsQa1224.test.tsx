import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import CalendarGrid from './calendar/CalendarGrid';
import { pmsForecast } from './PMSForecastCard';
import { predictionsPaused } from '@/lib/periodLate';
import type { CyclePrediction } from '@/hooks/useCyclePrediction';

// QA 2026-12-24 (live, period tracking and trying to conceive): last
// period 29 Oct with a 28-day cycle, seen on 24 Dec = 28 days late. Home's
// hero said "No period logged for 56 days" (no predictions), but the stage
// page still showed "You are in the PMS window · period predicted 24 Dec",
// "Next 3 cycles: Period 24 Dec, in 0 days", and the calendar marked a
// fertile window 5-11 Dec and "24 Dec, today, predicted period": the
// prediction had rolled on by whole cycles.

const NOW = new Date(2026, 11, 24, 20, 0);
const records = [
  { period_start_date: '2026-10-29', period_end_date: '2026-11-02', cycle_length: 28 },
  { period_start_date: '2026-10-01', period_end_date: '2026-10-05', cycle_length: 28 },
];

describe('predictionsPaused (more than 14 days late, as Home)', () => {
  it('is on 28 days late, off at 14 days late and when not late', () => {
    expect(predictionsPaused(records, null, NOW)).toBe(true);
    expect(predictionsPaused(records, null, new Date(2026, 11, 10, 9))).toBe(false); // 14 days late
    expect(predictionsPaused(records, null, new Date(2026, 10, 20, 9))).toBe(false); // not late
    expect(predictionsPaused([], null, NOW)).toBe(false);
  });

  it('reads the newest start whatever the order, and a stored length missing falls back to 28', () => {
    expect(predictionsPaused([...records].reverse(), null, NOW)).toBe(true);
    expect(predictionsPaused([{ period_start_date: '2026-11-20', cycle_length: null }], null, NOW)).toBe(false);
  });

  it('an ovulation found this cycle that moved the period later counts from that day', () => {
    expect(predictionsPaused(records, new Date(2026, 11, 20), NOW)).toBe(false);
  });
});

describe('PMS forecast', () => {
  it('no PMS window once the predicted day has passed (late), not the next cycle rolled on', () => {
    expect(pmsForecast(records, NOW)).toBeNull();
    // 2 days late: no "PMS window" for the cycle after either.
    expect(pmsForecast(records, new Date(2026, 10, 28, 9))).toBeNull();
  });

  it('still forecasts the PMS window before the period, and on the predicted day', () => {
    const before = pmsForecast(records, new Date(2026, 10, 23, 9));
    expect(before?.phase).toBe('pms');
    expect(before?.daysToNext).toBe(3);
    expect(pmsForecast(records, new Date(2026, 10, 26, 21))?.daysToNext).toBe(0);
  });
});

describe('Cycle calendar when predictions are paused', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); });

  // What the live prediction looked like: rolled on to 24 Dec.
  const rolled = {
    averageCycleLength: 28, averagePeriodLength: 5, confidenceWindow: 1, learnedCycles: [],
    predictedPeriodStart: new Date(2026, 11, 24), predictedOvulationDate: new Date(2026, 11, 10),
    ovulationBasedStart: null,
  } as unknown as CyclePrediction;

  const grid = (periodRecords: typeof records, month = new Date(2026, 11, 1)) => render(
    <CalendarGrid
      currentMonth={month}
      selectedDate={null}
      onSelectDate={vi.fn()}
      lastPeriodStart={new Date(2026, 9, 29)}
      cycleLength={28}
      periodLength={5}
      selectedMode="menstrual-cycle"
      daySignals={{}}
      prediction={rolled}
      periodRecords={periodRecords}
    />,
  );

  const labels = () => within(screen.getByRole('grid')).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? '');

  it('28 days late: no fertile window, ovulation, PMS days or predicted period in December', () => {
    grid(records);
    const l = labels();
    expect(l.find(x => x.startsWith('Thu 24 Dec'))).toBe('Thu 24 Dec, today');
    expect(l.filter(x => /fertile|ovulation|PMS|predicted/.test(x))).toEqual([]);
  });

  it('past, completed cycles keep their marks (October ovulation and PMS days)', () => {
    grid(records, new Date(2026, 9, 1));
    const l = labels();
    expect(l.some(x => /ovulation \(estimate\)/.test(x))).toBe(true);
    expect(l.some(x => /PMS days/.test(x))).toBe(true);
  });

  it('not late: the predictions are still drawn', () => {
    vi.setSystemTime(new Date(2026, 10, 10, 9));
    const onTime = { ...rolled, predictedPeriodStart: new Date(2026, 10, 26), predictedOvulationDate: new Date(2026, 10, 12) } as unknown as CyclePrediction;
    render(
      <CalendarGrid currentMonth={new Date(2026, 10, 1)} selectedDate={null} onSelectDate={vi.fn()}
        lastPeriodStart={new Date(2026, 9, 29)} cycleLength={28} periodLength={5} selectedMode="menstrual-cycle"
        daySignals={{}} prediction={onTime} periodRecords={records} />,
    );
    const l = labels();
    expect(l.some(x => /predicted period/.test(x))).toBe(true);
    expect(l.some(x => /fertile window/.test(x))).toBe(true);
  });
});
