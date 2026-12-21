// Menopause stage page (MenopauseDashboard): the last-period tracker and the
// hot-flash trend card. Pure, unit-tested (menopauseQa1221*.test.ts).
//
// QA 2026-12-21 (docs/qa-2026-12-21-menopause.md):
//  - days since the last period are local calendar days (localDay), not
//    milliseconds since UTC midnight;
//  - the tracker uses the STRAW+10 60-day line (late transition), the same
//    rule as the STRAW+10 card above it on the same page (straw10Stage.ts);
//  - the hot-flash badge compares the last 7 days with the 3 weeks before,
//    and only with 3+ logged days on each side and a change that clears the
//    bar "Your symptoms over time" uses (menopauseInsights: 0.75 a day and
//    25%). It used to compare with a 30-day mean that contained the same 7
//    days and showed "Up" / "Easing" for any difference, from one day.

import { differenceInCalendarDays } from 'date-fns';
import { localDay } from './localDay';
import { LATE_TRANSITION_GAP_DAYS } from './straw10Stage';
import { CONTRACEPTION_GAP_TEXT, lastPeriodMonths, menopauseConfirmation, ON_HRT_STAGE_TEXT, under40, UNDER_40_TEXT } from './bodyMap';

export interface LastPeriodTracker {
  daysSince: number;
  stage: 'reached' | 'unconfirmed' | 'late' | 'cycling';
  stageName: string;
  stageDescription: string;
}

export function lastPeriodTracker(
  lastStart: string | null | undefined,
  now = new Date(),
  who: { age?: number | null; contraception?: string | null; onHrt?: boolean } = {},
): LastPeriodTracker | null {
  const start = localDay(lastStart);
  if (!start) return null;
  const daysSince = Math.max(0, differenceInCalendarDays(now, start));
  // Re-review B3: on HRT her bleeds are withdrawal bleeds.
  if (who.onHrt) return { daysSince, stage: 'unconfirmed', stageName: 'Stage unclear', stageDescription: ON_HRT_STAGE_TEXT };
  // One 12-month rule with Home and the STRAW+10 card: calendar months (review point 4).
  if ((lastPeriodMonths(lastStart, now) ?? 0) >= 12) {
    const conf = menopauseConfirmation(who);
    if (!conf.reached) {
      return { daysSince, stage: 'unconfirmed', stageName: '12 months without a period', stageDescription: conf.note ?? '' };
    }
    return {
      daysSince, stage: 'reached', stageName: 'Menopause reached',
      stageDescription: `Twelve months without a period is the clinical definition of menopause, if you have had no period since (not just none logged). You may want to update your life-stage mode to After menopause.${conf.note ? ` ${conf.note}` : ''}`,
    };
  }
  if (daysSince >= LATE_TRANSITION_GAP_DAYS) {
    if (who.contraception) return { daysSince, stage: 'unconfirmed', stageName: 'Stage unclear', stageDescription: CONTRACEPTION_GAP_TEXT };
    // Re-review B2 (NG23 1.7.2): under 40, missed periods → see a doctor.
    if (under40(who.age)) return { daysSince, stage: 'unconfirmed', stageName: 'Worth seeing your doctor', stageDescription: UNDER_40_TEXT };
    return {
      daysSince, stage: 'late', stageName: 'Late perimenopause',
      stageDescription: '60 days or more since your last period: in STRAW+10 terms the late menopausal transition, which usually lasts 1–3 years. Hot flushes, sleep and mood changes are common now.',
    };
  }
  return {
    daysSince, stage: 'cycling', stageName: 'Still having periods',
    stageDescription: 'Your last period was within the last 60 days, so you are still having periods, even if they are irregular. Keep logging them to see the pattern.',
  };
}

const HOT = /Hot (?:flashes|flushes):\s*(\d+)/i;
const RECENT_DAYS = 7;
const PRIOR_DAYS = 30;
const MIN_SIDE = 3;

export interface HotFlashTrend {
  total7: number;
  avg7: number;
  daysLogged7: number;
  hasData: boolean;
  trend: 'down' | 'up' | null;
}

export function hotFlashTrend(signals: Array<{ signal_date: string; notes: string | null }>, now = new Date()): HotFlashTrend {
  const recent: number[] = [];
  const prior: number[] = [];
  for (const s of signals) {
    const m = HOT.exec(s.notes ?? '');
    const d = localDay(s.signal_date);
    if (!m || !d) continue;
    const n = parseInt(m[1], 10);
    const ago = differenceInCalendarDays(now, d);
    if (ago < 0 || ago >= PRIOR_DAYS) continue;
    (ago < RECENT_DAYS ? recent : prior).push(n);
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const total7 = recent.reduce((a, b) => a + b, 0);
  const avg7 = recent.length ? total7 / recent.length : 0;
  let trend: HotFlashTrend['trend'] = null;
  if (recent.length >= MIN_SIDE && prior.length >= MIN_SIDE) {
    const before = mean(prior);
    const diff = avg7 - before;
    if (Math.abs(diff) >= 0.75 && Math.abs(diff) >= 0.25 * Math.max(before, avg7)) trend = diff < 0 ? 'down' : 'up';
  }
  return { total7, avg7, daysLogged7: recent.length, hasData: recent.length + prior.length > 0, trend };
}
