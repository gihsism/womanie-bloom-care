import { DAY_MONTH_FMT, formatDayRange } from '@/lib/dateFormat';
import { useMemo } from 'react';
import { parseISO, differenceInCalendarDays, addDays, format, isSameDay } from 'date-fns';
import { MAX_LATE_DAYS } from '@/lib/todayItems';
import type { UserHealthContext } from './useUserHealthContext';
import {
  computeCyclePrediction,
  type PeriodRecord,
  type DaySignal,
  type CyclePrediction,
  type OnboardingEstimates,
} from '../../api/_lib/cycle-prediction';

// The prediction itself is pure and lives in api/_lib/cycle-prediction.ts,
// so the calendar feed (api/_lib/calendar-feed.ts) computes the same dates
// on the server. This hook only memoises it for the page.
export {
  getEffectiveEndDate,
  isActivePeriod,
  type PeriodRecord,
  type DaySignal,
  type PredictionTier,
  type CyclePrediction,
  type OnboardingEstimates,
} from '../../api/_lib/cycle-prediction';

export interface SymptomPattern {
  symptom: string;
  typicalDays: number[];
  frequency: number;
}

interface CyclePredictionInput {
  periodRecords: PeriodRecord[];
  daySignals: Record<string, DaySignal>;
  onboardingEstimates?: OnboardingEstimates;
  manualOverrides?: { cycleLength?: number; periodLength?: number };
  healthContext?: UserHealthContext;
  /** Pregnancy + early postpartum windows ('yyyy-MM-dd'); a gap across one is not a cycle. */
  breaks?: { start: string; end: string }[];
}

// Main prediction hook — always returns a prediction (never null)
export function useCyclePrediction({
  periodRecords,
  daySignals,
  onboardingEstimates,
  manualOverrides,
  healthContext,
  breaks,
}: CyclePredictionInput): CyclePrediction {
  return useMemo(
    () => computeCyclePrediction({ periodRecords, daySignals, onboardingEstimates, manualOverrides, healthContext, breaks }, new Date()),
    [periodRecords, daySignals, onboardingEstimates, manualOverrides, healthContext, breaks],
  );
}

// Symptom pattern recognition
export function useSymptomPatterns(
  periodRecords: PeriodRecord[],
  daySignals: Record<string, DaySignal>,
  cycleLength: number
): SymptomPattern[] {
  return useMemo(() => {
    if (periodRecords.length < 3) return [];
    const symptomOccurrences: Record<string, Record<number, number>> = {};
    const cycleCount = Math.min(periodRecords.length, 6);

    periodRecords.slice(0, cycleCount).forEach((record) => {
      const cycleStart = parseISO(record.period_start_date);
      for (let day = 0; day < cycleLength; day++) {
        const dateKey = format(addDays(cycleStart, day), 'yyyy-MM-dd');
        const signal = daySignals[dateKey];
        if (signal?.symptoms) {
          signal.symptoms.forEach(symptom => {
            if (!symptomOccurrences[symptom]) symptomOccurrences[symptom] = {};
            if (!symptomOccurrences[symptom][day + 1]) symptomOccurrences[symptom][day + 1] = 0;
            symptomOccurrences[symptom][day + 1]++;
          });
        }
      }
    });

    const patterns: SymptomPattern[] = [];
    const threshold = cycleCount * 0.7;
    Object.entries(symptomOccurrences).forEach(([symptom, dayOccurrences]) => {
      const typicalDays: number[] = [];
      let total = 0;
      Object.entries(dayOccurrences).forEach(([day, count]) => {
        if (count >= threshold) typicalDays.push(parseInt(day));
        total += count;
      });
      if (typicalDays.length > 0) {
        patterns.push({ symptom, typicalDays: typicalDays.sort((a, b) => a - b), frequency: (total / cycleCount) * 100 });
      }
    });
    return patterns.sort((a, b) => b.frequency - a.frequency);
  }, [periodRecords, daySignals, cycleLength]);
}

/**
 * Cycle day today (1 = first day of the last logged period), in local
 * calendar days. Past the predicted start it keeps counting (day 31 of a
 * 28-day cycle: her period is late), as Home's dial does; the % wrap said
 * "3rd day of cycle" there (QA 2026-12-21). Only once the log is clearly
 * stale (more than MAX_LATE_DAYS late, like Home) does it wrap round.
 */
export function getCurrentCycleDay(lastPeriodStart: Date, cycleLength: number): number {
  const diffDays = differenceInCalendarDays(new Date(), lastPeriodStart);
  if (diffDays >= 0 && diffDays <= cycleLength + MAX_LATE_DAYS) return diffDays + 1;
  const day = (diffDays % cycleLength) + 1;
  return day > 0 ? day : day + cycleLength;
}

export function isInFertileWindow(date: Date, start: Date, end: Date): boolean {
  return date.getTime() >= start.getTime() && date.getTime() <= end.getTime();
}

export function isOvulationDay(date: Date, predicted: Date): boolean {
  return isSameDay(date, predicted);
}

/** One date only when the window is ±1 day; a window widened by labs or age is a range (QA 2026-12-21). */
export function predictionIsOneDay(prediction: Pick<CyclePrediction, 'isRegular' | 'confidenceWindow'>): boolean {
  return prediction.isRegular && prediction.confidenceWindow <= 1;
}

export function getPredictionMessage(prediction: CyclePrediction): string {
  if (predictionIsOneDay(prediction)) {
    return `Expected ${format(prediction.predictedPeriodStart, DAY_MONTH_FMT)}`;
  }
  const rangeStart = addDays(prediction.predictedPeriodStart, -prediction.confidenceWindow);
  const rangeEnd = addDays(prediction.predictedPeriodStart, prediction.confidenceWindow);
  // "18-22 Jan"; both months when the window crosses one ("29 Jan-4 Feb").
  return `Expected ${formatDayRange(rangeStart, rangeEnd)}`;
}
