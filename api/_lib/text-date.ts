// Cut-off dates for the columns that hold a calendar date as TEXT
// ('YYYY-MM-DD'): period_tracking.period_start_date / period_end_date,
// daily_health_signals.signal_date, *_extracted_data.date_recorded.
//
// Postgres has no `text >= timestamptz` operator, so a filter written as
// `period_start_date >= NOW() - INTERVAL '2 years'` fails on every call
// (42883) and took the whole query down with it: the doctor's patient chart,
// its Trends tab and the doctor's day list all answered 500 (QA 2026-12-24).
// Pass the cut-off as a 'YYYY-MM-DD' parameter instead: an untyped parameter
// takes the column's type, so it compares correctly as text today and would
// still work if a column became a real date.

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 'YYYY-MM-DD' (UTC) of `days` days before `now`. */
export function ymdDaysAgo(days: number, now: Date = new Date()): string {
  return ymd(new Date(now.getTime() - days * 86_400_000));
}

/** 'YYYY-MM-DD' (UTC) of `months` calendar months before `now` (day clamped to the month's end). */
export function ymdMonthsAgo(months: number, now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() - months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return ymd(new Date(Date.UTC(y, m, Math.min(now.getUTCDate(), last))));
}
