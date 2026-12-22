// Contraceptive pill ticks are stored inside daily_health_signals.notes
// as "Pill: on-time" / "Pill: late" / "Pill: missed" (written by the
// contraception card and DailyLogging). Shared parser so the card and
// Home's "Today" list never disagree.

import { ACTIVE_DAYS, isPillType } from './missedPill';

export type PillStatus = 'on-time' | 'late' | 'missed';

export function parsePillStatus(notes: string | null | undefined): PillStatus | null {
  if (!notes) return null;
  const match = notes.match(/Pill:\s*(on-time|late|missed)/i);
  if (!match) return null;
  return match[1].toLowerCase() as PillStatus;
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Last pack day with a hormone pill for her saved pill type (lib/missedPill.ts
 * ACTIVE_DAYS): combined 21/7 -> 21, combined 24/4 and drospirenone 24/4 ->
 * 24, other mini-pills -> 28 (no break). Nothing saved / unknown -> 21, the
 * card's default (combined 21/7), so existing accounts behave as before.
 * Added 2026-12-21: days 22-24 of a 24/4 pack hold hormones and must not be
 * treated as the pill-free week (no reminder, no "missed it?" question).
 */
export function lastHormonePillDay(pillType: unknown): number {
  return isPillType(pillType) ? ACTIVE_DAYS[pillType] : 21;
}

/**
 * Yesterday has no pill tick although she ticks regularly (any tick in the
 * last 7 days), outside the pill-free week (its first day still asks about
 * the last active pill) and pack day 1 — the case where
 * Home asks "Yesterday's pill not ticked. Missed it?" (lib/todayItems.ts),
 * so the contraception card offers to answer it.
 */
export function yesterdayPillUnanswered(
  rows: Array<{ signal_date: string; notes: string | null }>,
  packDay: number | null,
  now = new Date(),
  lastHormoneDay = 21,
): boolean {
  // Day 1: yesterday was a break day (only when the pack has a break).
  // The first break day still asks: yesterday was the last active pill, and a
  // miss in the last active week changes the advice (FSRH: skip the break;
  // review 2026-12-22).
  if (packDay != null && ((packDay > lastHormoneDay + 1) || (packDay === 1 && lastHormoneDay < 28))) return false;
  const yesterday = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const weekAgo = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
  const ticked = rows.filter(r => String(r.signal_date).slice(0, 10) >= weekAgo && parsePillStatus(r.notes) != null);
  return ticked.length > 0 && !ticked.some(r => String(r.signal_date).slice(0, 10) === yesterday);
}

/** Pack day 1–28 from the pack start date (yyyy-MM-dd), cycling through 28-day packs. */
export function pillPackDay(packStartDate: string | null, now = new Date()): number | null {
  if (!packStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(packStartDate)) return null;
  const [y, m, d] = packStartDate.split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((today - start) / 86_400_000);
  if (days < 0) return null;
  return (days % 28) + 1;
}
