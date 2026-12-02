import { DAY_MONTH_FMT, formatDayRange } from '@/lib/dateFormat';
import { useMemo } from 'react';
import { parseISO, differenceInDays, addDays, format, isSameDay, startOfDay } from 'date-fns';
import type { UserHealthContext } from './useUserHealthContext';
import { detectOvulation, learnLuteal, type OvulationEstimate, type LearnedCycle } from '@/lib/ovulation';

// Types
export interface PeriodRecord {
  id?: string;
  period_start_date: string;
  period_end_date: string | null; // null = active/unconfirmed period
  cycle_length: number;
}

export interface DaySignal {
  date: string;
  symptoms: string[];
  intercourse: { protected: boolean; timestamp?: string }[];
  mood: string[];
  discharge: string;
  notes: string;
}

export type PredictionTier = 1 | 2 | 3 | 4;

export interface CyclePrediction {
  predictedPeriodStart: Date;
  predictedPeriodEnd: Date;
  confidenceWindow: number;
  averageCycleLength: number;
  averagePeriodLength: number;
  standardDeviation: number;
  isRegular: boolean;
  predictedOvulationDate: Date;
  fertileWindowStart: Date;
  fertileWindowEnd: Date;
  pmsWindowStart: Date;
  confidenceLevel: 'low' | 'medium' | 'high';
  /** Number of logged periods (not cycles). */
  cyclesLogged: number;
  /** Cycle lengths actually used: gaps that are plausible and don't cross a pregnancy. */
  cyclesCounted: number;
  dataQualityMessage: string;
  tier: PredictionTier;
  tierLabel: string;
  cycleTrend: 'stable' | 'lengthening' | 'shortening' | 'irregular';
  currentCycleAnomaly: boolean;
  anomalyMessage?: string;
  excludedCycles: number;
  // Lab- and age-aware caveats. Empty array when no risk factors were
  // detected. Each entry is a one-line explanation safe to render
  // alongside the prediction (e.g. "TSH 5.2 mIU/L — thyroid out of
  // range can lengthen cycles; the prediction window may be off").
  riskFactors: string[];
  // True when an age-bracket adjustment widened the confidence window
  // (perimenopausal variability is normal, shouldn't be flagged as
  // "irregular" the same way it would be at 25).
  ageAdjusted: boolean;
  // Personal ovulation model (src/lib/ovulation.ts). lutealLength is HER
  // second-half length when LH / temperature logs let us learn it.
  lutealLength: number;
  lutealSource: 'personal' | 'default';
  // Ovulation found in the running cycle from her own signs (null = not yet).
  currentOvulation: OvulationEstimate | null;
  // Past cycles where an ovulation day was found.
  learnedCycles: LearnedCycle[];
}

export interface SymptomPattern {
  symptom: string;
  typicalDays: number[];
  frequency: number;
}

export interface OnboardingEstimates {
  cycleLength?: number;
  periodLength?: number;
  lastPeriodStart?: string;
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

// Constants
const POPULATION_CYCLE_LENGTH = 28.5;
const POPULATION_PERIOD_LENGTH = 5;
const MIN_VALID_CYCLE = 18;
const MAX_VALID_CYCLE = 60;

// Stats helpers
const calculateMean = (values: number[]): number => {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
};

const calculateStandardDeviation = (values: number[]): number => {
  if (values.length < 2) return 0;
  const mean = calculateMean(values);
  return Math.sqrt(calculateMean(values.map(v => Math.pow(v - mean, 2))));
};

const calculateWeightedAverage = (values: number[]): number => {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  const totalWeight = values.reduce((sum, _, i) => sum + (values.length - i), 0);
  return values.reduce((sum, val, i) => sum + val * ((values.length - i) / totalWeight), 0);
};

/**
 * Get the effective end date for a period record.
 * If end_date is null (active period), use start + avgPeriodLength as predicted end.
 */
export function getEffectiveEndDate(record: PeriodRecord, avgPeriodLength: number): string {
  if (record.period_end_date) return record.period_end_date;
  return format(addDays(parseISO(record.period_start_date), avgPeriodLength - 1), 'yyyy-MM-dd');
}

/**
 * Check if a period record is still active (no confirmed end date).
 */
export function isActivePeriod(record: PeriodRecord): boolean {
  return record.period_end_date === null;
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
  return useMemo(() => {
    const sortedRecords = [...periodRecords].sort(
      (a, b) => new Date(b.period_start_date).getTime() - new Date(a.period_start_date).getTime()
    );

    const cyclesLogged = sortedRecords.length;

    // Calculate cycle lengths from consecutive periods
    // A gap with a pregnancy inside it is not a cycle (and not a logging
    // error either): leave it out quietly, as "Your cycle, explained" does.
    const rawCycleLengths: number[] = [];
    for (let i = 0; i < sortedRecords.length - 1; i++) {
      const a = String(sortedRecords[i + 1].period_start_date).slice(0, 10);
      const b = String(sortedRecords[i].period_start_date).slice(0, 10);
      if ((breaks ?? []).some(br => br.start < b && br.end > a)) continue;
      const currentStart = parseISO(sortedRecords[i].period_start_date);
      const previousStart = parseISO(sortedRecords[i + 1].period_start_date);
      rawCycleLengths.push(differenceInDays(currentStart, previousStart));
    }

    const validCycleLengths = rawCycleLengths.filter(
      len => len >= MIN_VALID_CYCLE && len <= MAX_VALID_CYCLE
    );
    const excludedCycles = rawCycleLengths.length - validCycleLengths.length;
    const cyclesCounted = validCycleLengths.length;

    // Calculate CONFIRMED period lengths (only from records with a real end_date, not legacy end===start)
    const confirmedPeriodLengths = sortedRecords
      .filter(r => r.period_end_date !== null && r.period_end_date !== r.period_start_date)
      .map(r => differenceInDays(parseISO(r.period_end_date!), parseISO(r.period_start_date)) + 1)
      .filter(len => len >= 2 && len <= 14);

    // ─── Determine Tier & averages ───
    let tier: PredictionTier;
    let tierLabel: string;
    let avgCycleLength: number;
    let avgPeriodLength: number;

    const hasOnboarding = !!(onboardingEstimates?.cycleLength);
    const hasValidPersonalCycles = validCycleLengths.length > 0;

    // Period length fallback cascade: confirmed personal → onboarding → population
    const getAvgPeriodLength = () => {
      if (confirmedPeriodLengths.length > 0) return Math.round(calculateMean(confirmedPeriodLengths));
      if (onboardingEstimates?.periodLength) return onboardingEstimates.periodLength;
      return POPULATION_PERIOD_LENGTH;
    };

    if (cyclesLogged === 0 && !hasOnboarding) {
      tier = 1;
      tierLabel = 'Based on typical cycle statistics — start tracking to personalise';
      avgCycleLength = Math.round(POPULATION_CYCLE_LENGTH);
      avgPeriodLength = POPULATION_PERIOD_LENGTH;
    } else if (cyclesLogged === 0 && hasOnboarding) {
      tier = 2;
      tierLabel = 'Based on your estimates';
      avgCycleLength = onboardingEstimates!.cycleLength!;
      avgPeriodLength = onboardingEstimates?.periodLength || POPULATION_PERIOD_LENGTH;
    } else if (validCycleLengths.length < 3 && cyclesLogged >= 1) {
      tier = 3;
      tierLabel = 'Based on your tracked cycles';
      avgCycleLength = hasValidPersonalCycles
        ? Math.round(calculateMean(validCycleLengths))
        : hasOnboarding ? onboardingEstimates!.cycleLength! : Math.round(POPULATION_CYCLE_LENGTH);
      avgPeriodLength = getAvgPeriodLength();
    } else {
      tier = 4;
      tierLabel = 'Based on your personal cycle pattern';
      avgCycleLength = Math.round(calculateWeightedAverage(validCycleLengths));
      avgPeriodLength = getAvgPeriodLength();
    }

    // Manual overrides always win
    if (manualOverrides?.cycleLength) avgCycleLength = manualOverrides.cycleLength;
    if (manualOverrides?.periodLength) avgPeriodLength = manualOverrides.periodLength;

    // ─── Compute Dates ───
    const now = new Date();

    let lastCycleStart: Date;
    if (sortedRecords.length > 0) {
      lastCycleStart = parseISO(sortedRecords[0].period_start_date);
    } else if (onboardingEstimates?.lastPeriodStart) {
      lastCycleStart = parseISO(onboardingEstimates.lastPeriodStart);
    } else {
      lastCycleStart = addDays(now, -14);
    }

    // Personal ovulation: learn her luteal length from past cycles and look
    // for this cycle's ovulation in her logged signs (LH, BBT, mucus, labs).
    const progesterone = healthContext?.labs.progesterone ?? null;
    const signals = daySignals ?? {};
    const luteal = learnLuteal(sortedRecords.map(r => r.period_start_date), signals, progesterone);
    const lutealLength = luteal.lutealLength;
    const currentOvulation = sortedRecords.length > 0 ? detectOvulation(signals, lastCycleStart, now, progesterone) : null;
    const preciseCurrent = currentOvulation && currentOvulation.confidence !== 'low' ? currentOvulation : null;

    let predictedPeriodStart = addDays(lastCycleStart, avgCycleLength);
    // Compare with the start of today, not this minute: the due day itself
    // is still "today", not a reason to jump a whole cycle ahead (from 00:01
    // on the due day Home said "Day 29 of 56, next period in 28 days" while
    // its Today row said "Period likely today").
    while (predictedPeriodStart < startOfDay(now)) {
      predictedPeriodStart = addDays(predictedPeriodStart, avgCycleLength);
    }
    // Ovulation seen this cycle → the period follows one luteal phase later.
    // That beats any average of cycle lengths (unless she set it by hand).
    if (preciseCurrent && !manualOverrides?.cycleLength) {
      const fromOv = addDays(preciseCurrent.date, lutealLength);
      if (differenceInDays(fromOv, now) >= -1) predictedPeriodStart = fromOv;
    }
    const predictedPeriodEnd = addDays(predictedPeriodStart, avgPeriodLength - 1);

    const predictedOvulationDate = preciseCurrent && differenceInDays(predictedPeriodStart, preciseCurrent.date) < 20
      ? preciseCurrent.date
      : addDays(predictedPeriodStart, -lutealLength);
    const fertileWindowStart = addDays(predictedOvulationDate, -5);
    const fertileWindowEnd = addDays(predictedOvulationDate, 1);
    const pmsWindowStart = addDays(predictedPeriodStart, -5);

    // ─── Statistics ───
    const standardDeviation = validCycleLengths.length >= 2
      ? calculateStandardDeviation(validCycleLengths) : 0;

    // Age- and lab-aware regularity threshold. Default is 3-day SD =
    // "regular." Perimenopausal women (age ≥ 40) routinely vary more
    // than that without anything being wrong — bump to 5 days before
    // flagging irregularity. Conversely, if a PCOS / thyroid pattern
    // is in the labs, even a small variance deserves a caveat.
    let regularityThreshold = 3;
    let ageAdjusted = false;
    if (healthContext?.age !== null && healthContext?.age !== undefined && healthContext.age >= 40) {
      regularityThreshold = 5;
      ageAdjusted = true;
    }
    const isRegular = standardDeviation < regularityThreshold;
    const baseWindow = isRegular ? 1 : Math.min(Math.ceil(standardDeviation), 7);
    // Widen the window when we have signal that the prediction is less
    // reliable than the variance alone implies.
    let confidenceWindow = baseWindow;
    if (healthContext?.tshOutOfRange) confidenceWindow = Math.min(confidenceWindow + 1, 7);
    if (healthContext?.highFsh) confidenceWindow = Math.min(confidenceWindow + 1, 7);
    if (healthContext?.pcosLhFshPattern) confidenceWindow = Math.min(confidenceWindow + 2, 10);
    // Ovulation confirmed this cycle: the luteal phase barely varies, so the
    // next period is known to about a day (two if the luteal is the default).
    if (preciseCurrent && !manualOverrides?.cycleLength) confidenceWindow = luteal.source === 'personal' ? 1 : 2;

    let confidenceLevel: 'low' | 'medium' | 'high' = 'low';
    let dataQualityMessage = '';

    if (tier === 1) {
      confidenceLevel = 'low';
      dataQualityMessage = 'Using population averages. Log your periods for personal predictions.';
    } else if (tier === 2) {
      confidenceLevel = 'low';
      dataQualityMessage = 'Using your onboarding estimates. Log periods for better accuracy.';
    } else if (tier === 3) {
      confidenceLevel = cyclesLogged >= 2 ? 'medium' : 'low';
      dataQualityMessage = cyclesCounted > 0
        ? `Based on ${cyclesCounted} tracked cycle${cyclesCounted > 1 ? 's' : ''}. Log more for better accuracy.`
        : `Based on ${cyclesLogged} logged period${cyclesLogged > 1 ? 's' : ''}. Log more for better accuracy.`;
    } else {
      confidenceLevel = cyclesLogged >= 6 ? 'high' : 'medium';
      dataQualityMessage = cyclesCounted >= 6
        ? `Based on ${cyclesCounted} logged cycles`
        : `Based on ${cyclesCounted} cycles. More data = higher accuracy.`;
    }

    // ─── Trend analysis ───
    let cycleTrend: 'stable' | 'lengthening' | 'shortening' | 'irregular' = 'stable';
    if (validCycleLengths.length >= 3) {
      if (standardDeviation > 7) {
        cycleTrend = 'irregular';
      } else {
        const recent = validCycleLengths.slice(0, 3);
        const older = validCycleLengths.slice(3, 6);
        if (older.length > 0) {
          const diff = calculateMean(recent) - calculateMean(older);
          if (diff > 2) cycleTrend = 'lengthening';
          else if (diff < -2) cycleTrend = 'shortening';
        }
      }
    }

    // ─── Anomaly detection ───
    let currentCycleAnomaly = false;
    let anomalyMessage: string | undefined;

    if (sortedRecords.length > 0) {
      const lastEndStr = sortedRecords[0].period_end_date;
      if (lastEndStr) {
        const lastPeriodEnd = parseISO(lastEndStr);
        const daysSince = differenceInDays(now, lastPeriodEnd);
        const expected = avgCycleLength + (2 * standardDeviation);
        if (daysSince > expected && daysSince > 45) {
          currentCycleAnomaly = true;
          // Late = days past the expected start (last start + average cycle),
          // not days since the period ended minus a cycle (that undercounts
          // by the length of her period).
          const lateBy = differenceInDays(now, addDays(parseISO(sortedRecords[0].period_start_date), avgCycleLength));
          anomalyMessage = `Your period is ${lateBy} days late. If concerned, consider consulting a healthcare provider.`;
        }
      }
    }

    if (excludedCycles > 0) {
      const msg = 'One of your cycles was excluded — it may have been logged incorrectly. You can review it in Cycle History.';
      anomalyMessage = anomalyMessage ? `${anomalyMessage} ${msg}` : msg;
      currentCycleAnomaly = true;
    }

    // ─── Lab-derived risk factors ───
    // Lines for each lab signal that affects cycle reliability. UI
    // surfaces these next to the prediction so the patient knows why
    // the window widened, or why "irregular" is showing up.
    const riskFactors: string[] = [];
    if (healthContext?.tshOutOfRange && healthContext.labs.tsh) {
      const v = healthContext.labs.tsh.value;
      riskFactors.push(
        `TSH ${v} mIU/L is outside 0.4–4.0; thyroid issues can lengthen or disrupt cycles.`
      );
    }
    if (healthContext?.menopausalFsh && healthContext.labs.fsh) {
      riskFactors.push(
        `FSH ${healthContext.labs.fsh.value} IU/L is in the menopausal range — cycle predictions become unreliable as ovulation stops.`
      );
    } else if (healthContext?.highFsh && healthContext.labs.fsh) {
      riskFactors.push(
        `FSH ${healthContext.labs.fsh.value} IU/L is above 10 — diminished ovarian reserve makes ovulation timing more variable.`
      );
    }
    if (healthContext?.pcosLhFshPattern) {
      riskFactors.push(
        'LH/FSH ratio > 2 with elevated LH — a PCOS pattern that often produces longer, less predictable cycles.'
      );
    }
    if (healthContext?.highProlactin && healthContext.labs.prolactin) {
      riskFactors.push(
        `Prolactin ${healthContext.labs.prolactin.value} ng/mL is elevated — can suppress ovulation and skip cycles entirely.`
      );
    }
    if (healthContext?.highTestosterone && healthContext.labs.testosterone_total) {
      riskFactors.push(
        `Total testosterone ${healthContext.labs.testosterone_total.value} ng/dL is above normal — often co-occurs with cycle irregularity.`
      );
    }
    if (ageAdjusted && cyclesLogged >= 3) {
      riskFactors.push(
        `Perimenopausal range (age ${healthContext?.age}): more cycle variance is normal — the prediction allows a wider window than for younger users.`
      );
    }

    return {
      predictedPeriodStart, predictedPeriodEnd, confidenceWindow,
      averageCycleLength: avgCycleLength, averagePeriodLength: avgPeriodLength,
      standardDeviation, isRegular,
      predictedOvulationDate, fertileWindowStart, fertileWindowEnd, pmsWindowStart,
      confidenceLevel, cyclesLogged, cyclesCounted, dataQualityMessage,
      tier, tierLabel, cycleTrend,
      currentCycleAnomaly, anomalyMessage, excludedCycles,
      riskFactors, ageAdjusted,
      lutealLength, lutealSource: luteal.source, currentOvulation, learnedCycles: luteal.cycles,
    };
  }, [periodRecords, daySignals, onboardingEstimates, manualOverrides, healthContext, breaks]);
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

export function getCurrentCycleDay(lastPeriodStart: Date, cycleLength: number): number {
  const diffDays = differenceInDays(new Date(), lastPeriodStart);
  const day = (diffDays % cycleLength) + 1;
  return day > 0 ? day : day + cycleLength;
}

export function isInFertileWindow(date: Date, start: Date, end: Date): boolean {
  return date.getTime() >= start.getTime() && date.getTime() <= end.getTime();
}

export function isOvulationDay(date: Date, predicted: Date): boolean {
  return isSameDay(date, predicted);
}

export function getPredictionMessage(prediction: CyclePrediction): string {
  if (prediction.isRegular) {
    return `Expected ${format(prediction.predictedPeriodStart, DAY_MONTH_FMT)}`;
  }
  const rangeStart = addDays(prediction.predictedPeriodStart, -prediction.confidenceWindow);
  const rangeEnd = addDays(prediction.predictedPeriodStart, prediction.confidenceWindow);
  // "18-22 Jan"; both months when the window crosses one ("29 Jan-4 Feb").
  return `Expected ${formatDayRange(rangeStart, rangeEnd)}`;
}
