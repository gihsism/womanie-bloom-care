import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Live (QA 2026-11-26): last period 4 Nov, 28-day cycle, on 3 Dec Home's
// Today list said "Period 1 day late?" while the hero above it said
// "Day 30 of 56 · Next period in 27 days" (the prediction had rolled on to
// the next cycle). Without a prediction, the stored length wrapped to day 2.
const model = vi.hoisted(() => ({ value: { loaded: false, periodRecords: [] as unknown[], prediction: {} as Record<string, unknown> } }));
vi.mock('@/hooks/useCycleModel', () => ({ useCycleModel: () => model.value }));
vi.mock('@/integrations/db/client', () => ({ db: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

import CycleDialHero from './CycleDialHero';

const show = () => render(
  <MemoryRouter><CycleDialHero lastPeriodStart={new Date(2026, 10, 4)} cycleLength={28} mode="menstrual-cycle" model={model.value as never} /></MemoryRouter>,
);

describe('CycleDialHero when the period is late', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 3, 20, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  it('says late, not "next period in 27 days", when the prediction rolled forward', () => {
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2026, 11, 30), predictedOvulationDate: new Date(2026, 11, 16), averageCycleLength: 28, averagePeriodLength: 5 },
    };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Day 30');
    expect(screen.getByText('Period 1 day late? Log it if it started.')).toBeTruthy();
    expect(screen.queryByText(/Next period in/)).toBeNull();
  });

  it('does not wrap round to day 2 before the prediction has loaded, and does not flash "late" yet', () => {
    model.value = { loaded: false, periodRecords: [], prediction: {} };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Day 30');
    // An ovulation found this cycle may move the period: "late" waits for the prediction (QA 2026-12-21).
    expect(screen.queryByText(/late/)).toBeNull();
  });

  // Live (QA 2026-12-02, 04:00): on the due day itself the hero said
  // "Day 29 of 56 · Next period in 28 days, around Wed 30 Dec" while the
  // Today row under it said "Period likely today".
  it('on the due day says "likely today", never "next period in 28 days"', () => {
    vi.setSystemTime(new Date(2026, 11, 2, 4, 0));
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2026, 11, 2), predictedOvulationDate: new Date(2026, 10, 18), averageCycleLength: 28, averagePeriodLength: 5 },
    };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Day 29');
    expect(screen.getByText('Period likely today. Log it if it started.')).toBeTruthy();
    expect(screen.queryByText(/Next period in/)).toBeNull();
    expect(screen.queryByText(/Day 1\b/)).toBeNull();
  });

  it('on time it still shows "Day N of L" and the next period', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0));
    model.value = { loaded: false, periodRecords: [], prediction: {} };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/Day 23\s*of 28/);
    expect(screen.getByText(/Next period in 6 days/)).toBeTruthy();
  });

  // QA 2026-12-21: more than 14 days late, no dial from a wrapped prediction.
  it('more than 14 days late says "No period logged for N days" and shows no next period or fertile window', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0)); // 46 days after 4 Nov
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2026, 11, 30), predictedOvulationDate: new Date(2026, 11, 16), averageCycleLength: 28, averagePeriodLength: 5, periodFromOvulation: false },
    };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('No period logged for 46 days');
    expect(screen.queryByText(/Next period|fertile window|late\?/i)).toBeNull();
  });

  it('not "late" when this cycle\'s ovulation moved the period later', () => {
    vi.setSystemTime(new Date(2026, 11, 3, 20, 0)); // 1 day past 4 Nov + 28
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2026, 11, 6), predictedOvulationDate: new Date(2026, 10, 22), averageCycleLength: 28, averagePeriodLength: 5, periodFromOvulation: true, ovulationBasedStart: new Date(2026, 11, 6) },
    };
    show();
    expect(screen.queryByText(/late\?/)).toBeNull();
    expect(screen.getByText(/Next period in 3 days/)).toBeTruthy();
  });

  it('a window wider than ±1 day is shown as a range, not one date', () => {
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0)); // day 17 of 4 Nov + 28
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2026, 11, 2), predictedOvulationDate: new Date(2026, 10, 18), averageCycleLength: 28, averagePeriodLength: 5, periodFromOvulation: false, isRegular: true, confidenceWindow: 3 },
    };
    show();
    expect(screen.getByText('Next period in about 12 days, between 29 Nov-5 Dec.')).toBeTruthy();
  });

  it('late from the ovulation-based day: counts from it, heading is the real cycle day', () => {
    vi.setSystemTime(new Date(2026, 11, 8, 12, 0)); // stored rule: 6 days late; ovulation says due 6 Dec
    model.value = {
      loaded: true,
      periodRecords: [{ period_start_date: '2026-11-04' }],
      prediction: { predictedPeriodStart: new Date(2027, 0, 3), predictedOvulationDate: new Date(2026, 11, 20), averageCycleLength: 28, averagePeriodLength: 5, periodFromOvulation: false, ovulationBasedStart: new Date(2026, 11, 6) },
    };
    show();
    expect(screen.getByRole('heading', { level: 2 }).textContent?.trim()).toBe('Day 35');
    expect(screen.getByText('Period 2 days late? Log it if it started.')).toBeTruthy();
  });
});
