// Records -> Results: each test's history (the "Trend (n)" row button and
// its chart) and the range bar on a result card. Pure, so the reading
// rules are unit-tested.
//
// Same rules as every other lab screen:
// - values and ranges go through the shared parser (labValue): "4,5" is
//   4.5, "1'250" is 1250, "3,5–5,0" is 3.5 to 5.0. The old parseFloat
//   readers made "4,5" 4 and missed decimal-comma ranges entirely;
// - one test = same kind of record + title trimmed / lower-cased
//   (labFlags testKey), so "Ferritin" and "ferritin " are one history;
// - a chart only plots readings in the latest reading's unit (spellings
//   of one unit match: "µg/L" = "ug/l"): glucose in mg/dL and mmol/L on
//   one line drew a 20-fold jump that never happened;
// - the same reading twice on one day (the same report uploaded again)
//   is one point;
// - a date-only day is shown as that calendar day in every time zone.

import { formatLabDay } from './health-trends';
import { normLabUnit, testKey, type TestRowLike } from './labFlags';
import { numberStylesByDocument, parseLabRange, parseLabValue, type LabParseContext, type NumberStyle } from './labValue';

export interface ResultRow extends TestRowLike {
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  date_recorded: string | null;
  document_id: string | null;
  data_type: string;
}

export interface ResultTrendPoint { date: string; value: number; refLow: number | null; refHigh: number | null }
export interface ResultTrendInfo { data: ResultTrendPoint[]; unit: string; latestStatus: string | null }
export interface ResultTrendSummary { title: string; trend: 'improving' | 'worsening' | 'stable'; detail: string }

const dayOf = (raw: string | null | undefined) => (raw ? /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] ?? null : null);

/** "2026-03-12" or "2026-03-12T00:00:00Z" -> "12 Mar 2026", the calendar day as printed. */
export function resultDay(raw: string | null | undefined): string | null {
  const d = dayOf(raw);
  return d ? formatLabDay(d) : null;
}

/** The range bar for one result: number and both limits, or null when there is nothing honest to draw. */
export function resultGauge(
  value: string | null | undefined,
  refRange: string | null | undefined,
  ctx: LabParseContext = {},
): { value: number; low: number; high: number } | null {
  const v = parseLabValue(value ?? null, ctx);
  // "< 0.5" is a bound, not a point; an ambiguous "1,250" is not drawn either.
  if (v.kind !== 'number' || v.value == null || v.check) return null;
  const r = parseLabRange(refRange ?? null, ctx);
  if (!r || r.low == null || r.high == null || r.check || !(r.high > r.low)) return null;
  return { value: v.value, low: r.low, high: r.high };
}

/**
 * Drops results that repeat one already listed from ANOTHER document: same
 * test, same day, same value as printed, same unit. That is the same
 * report uploaded twice, not a second test. Undated rows are kept.
 */
export function withoutRepeatUploads<T extends TestRowLike & { value: string | number | null; unit: string | null; document_id: string | null }>(rows: readonly T[]): T[] {
  const firstDoc = new Map<string, string | null>();
  return rows.filter(r => {
    const day = dayOf(r.date_recorded);
    if (!day || !r.title?.trim()) return true;
    const id = `${testKey(r)}|${day}|${String(r.value ?? '').trim()}|${normLabUnit(r.unit)}`;
    if (!firstDoc.has(id)) { firstDoc.set(id, r.document_id); return true; }
    return firstDoc.get(id) === r.document_id;
  });
}

/** Number style per document, for the parse contexts below. */
export function stylesFor(rows: readonly ResultRow[]): Map<string, NumberStyle | null> {
  return numberStylesByDocument(rows as ResultRow[]);
}

export const ctxFor = (r: ResultRow, styles: Map<string, NumberStyle | null>): LabParseContext => ({
  style: styles.get(r.document_id ?? '') ?? null,
  title: r.title,
  unit: r.unit,
});

export interface HistoryPoint<T extends ResultRow = ResultRow> { row: T; day: string; value: number }

/**
 * Each lab test's numeric readings, keyed by testKey: oldest first, latest
 * unit only, one point per day and value. Tests with a single reading are
 * included.
 */
export function latestUnitHistory<T extends ResultRow>(rows: readonly T[]): Map<string, HistoryPoint<T>[]> {
  const styles = stylesFor(rows);
  const byKey = new Map<string, HistoryPoint<T>[]>();
  for (const r of rows) {
    if (r.data_type !== 'lab_result' || !r.title?.trim()) continue;
    const day = dayOf(r.date_recorded);
    if (!day) continue;
    const v = parseLabValue(r.value, ctxFor(r, styles));
    if (v.kind !== 'number' || v.value == null) continue;
    const k = testKey(r);
    const list = byKey.get(k) ?? [];
    list.push({ row: r, day, value: v.value });
    byKey.set(k, list);
  }
  const out = new Map<string, HistoryPoint<T>[]>();
  for (const [k, list] of byKey) {
    // Newest first; stable, so on one day the row listed first wins.
    const newest = [...list].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    const unit = normLabUnit(newest[0].row.unit);
    const seen = new Set<string>();
    out.set(k, newest.filter(p => {
      if (normLabUnit(p.row.unit) !== unit) return false;
      const id = `${p.day}|${p.value}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).reverse());
  }
  return out;
}

/** Each lab test's chart (Trend (n) on Records -> Results), keyed by testKey. */
export function buildResultTrends(rows: readonly ResultRow[]): Map<string, ResultTrendInfo> {
  const styles = stylesFor(rows);
  const out = new Map<string, ResultTrendInfo>();
  for (const [k, kept] of latestUnitHistory(rows)) {
    const latest = kept[kept.length - 1].row;
    out.set(k, {
      data: kept.map(p => {
        const r = parseLabRange(p.row.reference_range, ctxFor(p.row, styles));
        const ok = r && !r.check && r.low != null && r.high != null;
        return { date: formatLabDay(p.day), value: p.value, refLow: ok ? r!.low : null, refHigh: ok ? r!.high : null };
      }),
      unit: latest.unit || '',
      latestStatus: latest.status,
    });
  }
  return out;
}

/** The one-line summary next to a trend (wording unchanged from the Results page). */
export function summariseTrend(title: string, info: ResultTrendInfo): ResultTrendSummary {
  const vals = info.data.map(d => d.value);
  const first = vals[0];
  const last = vals[vals.length - 1];
  const refHigh = info.data[info.data.length - 1].refHigh;
  const refLow = info.data[info.data.length - 1].refLow;
  const changePct = first > 0 ? Math.round(((last - first) / first) * 100) : 0;

  let trend: ResultTrendSummary['trend'] = 'stable';
  let detail = '';
  if (refHigh !== null && refLow !== null) {
    const isInRange = last >= refLow && last <= refHigh;
    const wasInRange = first >= refLow && first <= refHigh;
    if (!wasInRange && isInRange) { trend = 'improving'; detail = 'Back to a healthy range — great progress!'; }
    else if (wasInRange && !isInRange) { trend = 'worsening'; detail = 'Moved outside the healthy range — worth discussing with your doctor.'; }
    else if (Math.abs(changePct) <= 5) { detail = isInRange ? 'Staying steady in a healthy range.' : 'Still outside the healthy range, but stable.'; }
    else if (isInRange) { detail = `Changed ${Math.abs(changePct)}% but still healthy.`; }
    else {
      const movingToward = (last > refHigh && changePct < 0) || (last < refLow && changePct > 0);
      trend = movingToward ? 'improving' : 'worsening';
      detail = movingToward ? 'Moving toward the healthy range — heading in the right direction.' : 'Moving further from the healthy range — talk to your doctor.';
    }
  } else {
    detail = Math.abs(changePct) <= 5 ? 'Staying stable.' : `Changed ${Math.abs(changePct)}% across ${info.data.length} readings.`;
  }
  return { title, trend, detail };
}
