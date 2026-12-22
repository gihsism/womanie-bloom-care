// The cycle prediction (next period, fertile window, ovulation), pure.
//
// The single source: Home and the cycle calendar run it through
// src/hooks/useCyclePrediction.ts (a useMemo around computeCyclePrediction),
// and the calendar feed (api/_lib/calendar-feed.ts) runs the same function
// on the server, so a subscribed calendar shows the dates Home shows.
//
// Dates are local calendar days of the process running it: the browser's
// zone in the app; on the server the caller passes `now` as her wall clock
// (push-schedule.ts wallClock) and reads the results' local fields.

import { parseISO, differenceInDays, addDays, format, startOfDay } from 'date-fns';
import { detectOvulation, learnLuteal, type OvulationEstimate, type LearnedCycle, type ProgesteroneLab } from './ovulation.js';

export interface PeriodRecord {
  id?: string;
  period_start_date: string;
  period_end_date: string | null; // null = active/unconfirmed period
  cycle_length: number;
}

export interface DaySignal {
  date: string;
  symptoms: string[];
  intercourse: { protected: boolean; timestamp?: string; id?: string }[];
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
  // Personal ovulation model (api/_lib/ovulation.ts). lutealLength is HER
  // second-half length when LH / temperature logs let us learn it.
  lutealLength: number;
  lutealSource: 'personal' | 'default';
  // Ovulation found in the running cycle from her own signs (null = not yet).
  currentOvulation: OvulationEstimate | null;
  // Past cycles where an ovulation day was found.
  learnedCycles: LearnedCycle[];
  /** predictedPeriodStart was worked out from this cycle's ovulation (not rolled on by the average). */
  periodFromOvulation: boolean;
  /**
   * The period start this cycle's ovulation (LH / temperature) points to,
   * kept for as long as that ovulation is this cycle's: the rule every "late" reads
   * (lib/periodLate.ts). predictedPeriodStart drops it the day after, so a
   * late count read from that jumped (1 day late → 8 days late, or
   * "1 day late?" → "due in 1 day"). null when no ovulation was found or
   * she set her cycle length by hand.
   */
  ovulationBasedStart: Date | null;
}

export interface OnboardingEstimates {
  cycleLength?: number;
  periodLength?: number;
  lastPeriodStart?: string;
}

/** The parts of the app's UserHealthContext the prediction reads. */
interface LabLike { value: number; unit: string | null; dateRecorded: string | null }
export interface PredictionHealthContext {
  age: number | null;
  labs: {
    progesterone?: ProgesteroneLab;
    tsh?: LabLike;
    fsh?: LabLike;
    prolactin?: LabLike;
    testosterone_total?: LabLike;
  };
  tshOutOfRange: boolean | null;
  highFsh: boolean | null;
  menopausalFsh: boolean | null;
  pcosLhFshPattern: boolean | null;
  highProlactin: boolean | null;
  highTestosterone: boolean | null;
}

export interface CyclePredictionInput {
  periodRecords: PeriodRecord[];
  daySignals: Record<string, DaySignal>;
  onboardingEstimates?: OnboardingEstimates;
  manualOverrides?: { cycleLength?: number; periodLength?: number };
  healthContext?: PredictionHealthContext;
  /** Pregnancy + early postpartum windows ('yyyy-MM-dd'); a gap across one is not a cycle. */
  breaks?: { start: string; end: string }[];
}

// Constants
// 28, the same default the cycle calendar, the Home dial's fallback and
// "Next 3 cycles" ("Based on a 28-day default") use. It was 28.5, which
// Math.round made 29: with one logged period Home said "Day 8 of 29, next
// period around 1 Jan" while the calendar on the same account said 31 Dec.
const POPULATION_CYCLE_LENGTH = 28;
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

/** The full prediction at `now` — always returns one (never null). */
export function computeCyclePrediction({
  periodRecords,
  daySignals,
  onboardingEstimates,
  manualOverrides,
  healthContext,
  breaks,
}: CyclePredictionInput, now: Date = new Date()): CyclePrediction {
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
    let periodFromOvulation = false;
    let ovulationBasedStart: Date | null = null;
    if (preciseCurrent && !manualOverrides?.cycleLength) {
      const fromOv = addDays(preciseCurrent.date, lutealLength);
      if (differenceInDays(fromOv, now) >= -1) { predictedPeriodStart = fromOv; periodFromOvulation = true; }
      // Kept while this ovulation is the one found in this cycle: the
      // lateness rule itself turns it into "No period logged" 14 days past.
      // A 14-day cut here made an early ovulation jump back to the stored
      // rule (day 39 "14 late" -> day 40 "12 late").
      ovulationBasedStart = fromOv;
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
    // The window comes from her spread at every age. It used isRegular, so
    // at 40+ an SD of 3-5 days got ±1 day (narrower than the ±4-5 a woman
    // of 35 with the same cycles gets) while the perimenopause note below
    // promises "a wider window than for younger users" (QA 2026-12-21).
    // Cycles vary more in the menopausal transition (STRAW+10, Harlow et
    // al., Menopause 2012;19:387-395). The one extra day either side at 40+
    // is our own conservative product choice, not a STRAW figure.
    const baseWindow = standardDeviation < 3 ? 1 : Math.min(Math.ceil(standardDeviation), 7);
    // Widen the window when we have signal that the prediction is less
    // reliable than the variance alone implies.
    let confidenceWindow = baseWindow;
    if (ageAdjusted) confidenceWindow = Math.min(confidenceWindow + 1, 7);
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
      // Either can be real, not a logging slip (medical review 2026-12-21):
      // 60+ day gaps are a sign of the late menopausal transition (STRAW+10),
      // and bleeding under 18 days apart can be bleeding between periods.
      const longGaps = rawCycleLengths.filter(l => l > MAX_VALID_CYCLE).length;
      const shortGaps = rawCycleLengths.filter(l => l < MIN_VALID_CYCLE).length;
      const head = excludedCycles === 1
        ? 'One gap between your period starts was left out of the averages'
        : `${excludedCycles} gaps between your period starts were left out of the averages`;
      const notes: string[] = [];
      // "In your 40s" only when she is: under 40 (or age unknown) a real gap
      // this long is a reason to see a doctor, not an expected change.
      const age = healthContext?.age ?? null;
      if (longGaps > 0) {
        notes.push(age !== null && age >= 40
          ? `A gap over 60 days can be a missed log, but cycles can genuinely stretch this long ${age < 50 ? 'in your 40s' : 'as menopause approaches'}.`
          : 'A gap over 60 days can be a missed log; if it was real, a gap this long is worth mentioning to your doctor.');
      }
      if (shortGaps > 0) notes.push('Bleeding less than 18 days after a period can be a double entry; if it was real, bleeding between periods is worth mentioning to your doctor.');
      const msg = `${head} (under 18 or over 60 days). ${notes.join(' ')} You can review your periods in Cycle History.`;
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
        `${(healthContext?.age ?? 40) < 50 ? 'In your 40s' : 'From your 40s on'} cycles often vary more, so the prediction allows a wider window than for younger users.`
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
      periodFromOvulation, ovulationBasedStart,
    };
}
