// Exact response shapes for routes that hand another person's data out
// (the doctor's view of a patient). The SQL already names its columns, but
// a row is still copied key by key here, so a column added to a SELECT (or
// a SELECT * slipping back in) cannot ride along to the browser unnoticed.
// The route tests assert these exact key lists.

type Row = Record<string, unknown>;

/** One row with exactly `keys` (missing ones become null). */
export function pickRow<K extends string>(row: unknown, keys: readonly K[]): Record<K, unknown> {
  const src = row && typeof row === 'object' ? (row as Row) : {};
  const out = {} as Record<K, unknown>;
  for (const k of keys) out[k] = Object.prototype.hasOwnProperty.call(src, k) ? src[k] : null;
  return out;
}

/** Every row with exactly `keys`. */
export function pickRows<K extends string>(rows: unknown, keys: readonly K[]): Array<Record<K, unknown>> {
  return Array.isArray(rows) ? rows.map(r => pickRow(r, keys)) : [];
}
