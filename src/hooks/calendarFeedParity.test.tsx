import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCyclePrediction, type PeriodRecord, type DaySignal } from './useCyclePrediction';
import { buildFeedEvents } from '../../api/_lib/calendar-feed';

// The founder's rule: the calendar feed always matches Home. Home's dial runs
// useCyclePrediction (via useCycleModel); the feed runs the same pure
// function on the server. This pins them together, including a cycle where
// a positive LH test moved the prediction.

afterEach(() => vi.useRealTimers());

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('calendar feed matches Home', () => {
  const periods: PeriodRecord[] = [
    { period_start_date: '2026-08-12', period_end_date: '2026-08-16', cycle_length: 30 },
    { period_start_date: '2026-09-11', period_end_date: '2026-09-15', cycle_length: 30 },
    { period_start_date: '2026-10-12', period_end_date: '2026-10-17', cycle_length: 30 },
    { period_start_date: '2026-11-10', period_end_date: '2026-11-14', cycle_length: 30 },
  ];

  for (const [name, signals] of [
    ['average cycle', {}],
    ['LH positive this cycle', { '2026-11-24': { date: '2026-11-24', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: 'LH test: positive' } }],
  ] as Array<[string, Record<string, DaySignal>]>) {
    it(name, () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-02T11:00:00Z'));
      const home = renderHook(() => useCyclePrediction({ periodRecords: periods, daySignals: signals })).result.current;
      const feed = buildFeedEvents({
        userId: 'u1', prefs: { visits: false, period: true, fertile: true, checkups: false, pill: false, details: true },
        lifeStage: 'menstrual-cycle', now: new Date(), origin: 'https://womanie.info',
        appointments: [], periods, signals: Object.values(signals).map(s => ({ signal_date: s.date, notes: s.notes, discharge: s.discharge })),
        appData: {}, pregnancyDueDate: null, babies: [],
      });
      const period = feed.find(e => e.kind === 'period')!;
      const fertile = feed.find(e => e.kind === 'fertile')!;
      expect(ymd(period.allDay!.start)).toBe(ymd(home.predictedPeriodStart));
      expect(ymd(new Date(period.allDay!.end.getTime() - 86_400_000))).toBe(ymd(home.predictedPeriodEnd));
      expect(ymd(fertile.allDay!.start)).toBe(ymd(home.fertileWindowStart));
      expect(ymd(new Date(fertile.allDay!.end.getTime() - 86_400_000))).toBe(ymd(home.fertileWindowEnd));
    });
  }
});
