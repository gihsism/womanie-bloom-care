import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { computeCyclePrediction, type PeriodRecord } from '../../../../api/_lib/cycle-prediction';

vi.mock('@/hooks/useNotificationPrefs', () => ({ useNotificationPrefs: () => ({ cycleReminders: true }) }));

import TodayStatusCard from './TodayStatusCard';

// QA 2026-12-21 + medical review: the cycle calendar's Today card when her
// period is late, very late (stale) or on time.
const rec = (start: string, end: string | null = null, len = 28): PeriodRecord => ({ period_start_date: start, period_end_date: end, cycle_length: len });
const show = (records: PeriodRecord[], cycleDay: number) => {
  const prediction = computeCyclePrediction({ periodRecords: records, daySignals: {} }, new Date());
  return render(<TodayStatusCard cycleDay={cycleDay} periodLength={5} selectedMode="menstrual-cycle" prediction={prediction} periodRecords={records} />);
};

describe('TodayStatusCard', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('late: no "Low chance of pregnancy", neutral wording, no fertile window, the expected date', () => {
    vi.setSystemTime(new Date(2027, 0, 1, 10)); // 1 Dec + 28 = 29 Dec → 3 days late
    show([rec('2026-12-01', '2026-12-05')], 32);
    expect(screen.queryByText(/chance of pregnancy/i)).toBeNull();
    expect(screen.getByText('A late period has many causes; if pregnancy is possible, a test can tell.')).toBeTruthy();
    expect(screen.getByText('Period expected 3 days ago')).toBeTruthy();
    expect(screen.getByText('Period expected')).toBeTruthy(); // phase card
    expect(screen.queryByText(/Fertile window$|Ovulation phase|Follicular phase/)).toBeNull();
    expect(screen.getByText(/expected 29 Dec/)).toBeTruthy(); // "Next period:" line, not next month's
    expect(screen.queryByText(/days until next period/)).toBeNull();
    expect(screen.getByText(/Your period is 3 days later than expected/)).toBeTruthy();
  });

  it('one day late: singular', () => {
    vi.setSystemTime(new Date(2026, 11, 30, 10));
    show([rec('2026-12-01', '2026-12-05')], 30);
    expect(screen.getByText('Period expected 1 day ago')).toBeTruthy();
    expect(screen.getByText('day since your period was expected')).toBeTruthy();
  });

  it('more than 14 days late: "No period logged for N days", no prediction', () => {
    vi.setSystemTime(new Date(2027, 0, 13, 10)); // 43 days
    show([rec('2026-12-01', '2026-12-05')], 44);
    expect(screen.getAllByText('No period logged for 43 days').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Next period:/)).toBeNull();
    expect(screen.queryByText(/chance of pregnancy/i)).toBeNull();
    expect(screen.queryByText(/day of cycle/)).toBeNull();
    expect(screen.queryByText(/later than expected/)).toBeNull();
    // QA 2026-12-24: no prediction, so no confidence badge about one.
    expect(screen.queryByText(/confidence$/)).toBeNull();
  });

  it('on time: the chance line and days to the next period, singular for 1', () => {
    vi.setSystemTime(new Date(2026, 11, 28, 10)); // due 29 Dec
    show([rec('2026-12-01', '2026-12-05')], 28);
    expect(screen.getByText('Low chance of pregnancy')).toBeTruthy();
    expect(screen.getByText('1 day until next period')).toBeTruthy();
    expect(screen.getByText('day until next period')).toBeTruthy();
    expect(screen.queryByText(/later than expected/)).toBeNull();
    expect(screen.getByText(/ confidence$/)).toBeTruthy();
  });
});
