/**
 * A stored calendar date ('YYYY-MM-DD', or an ISO timestamp at UTC midnight)
 * as LOCAL midnight of that same day. new Date('2027-01-24') is UTC midnight,
 * which west of UTC (New York) is still the 23rd: the due date, last period
 * and IVF start then sat a day early (one day further along, a period shown
 * "late" a day too soon).
 */
export function localDay(raw: string | Date | null | undefined): Date | null {
  if (raw == null || raw === '') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw instanceof Date ? raw.toISOString() : String(raw));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}
