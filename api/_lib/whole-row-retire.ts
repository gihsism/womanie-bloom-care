// Retiring the old whole-row saves through /api/db (QA 2026-12-22, lost
// updates).
//
// Visit questions, the day log, account data and the IVF and birth plans
// are now saved through merge endpoints (/api/me/visit-questions,
// /api/me/day-log, /api/me/app-data, /api/me/plan), and the medicine form
// sends only the fields she changed. An app version from before that (an
// old tab, a copy kept by the service worker, the iOS app before it
// reloaded) still sends its whole copy of the row through /api/db, last
// write wins: it can undo a merge, e.g. share again a birth plan she
// unshared or move an IVF trigger time back.
//
// The current app marks every /api/db call with CLIENT_HEADER. It is a
// fixed "saves by merge" marker, not the build id: a tab of the current app
// left open across a deploy must keep working; only versions from before
// the merge saves lack it.
//
// From the cutoff (WHOLE_ROW_WRITES_CUTOFF as YYYY-MM-DD, default 2027-01-19, 4 weeks
// after the merge saves went out) an unmarked whole-row write to these
// tables is refused with 426 Upgrade Required. Until then it still goes
// through (so a phone that has not reloaded yet loses nothing) and is
// counted. Reads and deletes are never refused, and a marked call is never
// refused here. Set the variable to an earlier date to start refusing
// sooner, or to a later one to wait longer.
//
// The log line carries the table, the operation and a per-instance count:
// never the user, the row or anything she wrote.

export const CLIENT_HEADER = 'x-womanie-client';
export const CLIENT_MARKER = 'merge-1';
export const DEFAULT_CUTOFF = '2027-01-19';

// Per table, the writes an old version makes with its whole copy of a row.
// Adding a new medicine (insert) cannot undo anything, so only full
// medicine updates (and upserts) are retired.
const RETIRED: Record<string, ReadonlySet<string>> = {
  visit_questions: new Set(['insert', 'upsert', 'update']),
  daily_health_signals: new Set(['insert', 'upsert', 'update']),
  user_app_data: new Set(['insert', 'upsert', 'update']),
  ivf_plans: new Set(['insert', 'upsert', 'update']),
  birth_plans: new Set(['insert', 'upsert', 'update']),
  medications: new Set(['upsert', 'update']),
};

export function isRetiredWrite(table: unknown, operation: unknown): boolean {
  if (typeof table !== 'string' || typeof operation !== 'string') return false;
  if (!Object.prototype.hasOwnProperty.call(RETIRED, table)) return false;
  return RETIRED[table].has(operation);
}

export function hasCurrentMarker(headers: Record<string, unknown> | undefined): boolean {
  const v = headers?.[CLIENT_HEADER];
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === 'string' && s.trim() === CLIENT_MARKER;
}

/** Cutoff as epoch ms. An unreadable value falls back to the default, never to "no cutoff". */
export function cutoffMs(raw: string | undefined = process.env.WHOLE_ROW_WRITES_CUTOFF): number {
  // Strict YYYY-MM-DD (UTC midnight) only: Date.parse('1') is 2001, which
  // would start refusing at once.
  const v = raw?.trim() ?? '';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v) : NaN;
  return Number.isFinite(parsed) ? parsed : Date.parse(DEFAULT_CUTOFF);
}

export const OUTDATED_BODY = {
  error: 'This version of the app is out of date. Please reload Womanie to save.',
  code: 'client_outdated',
  reload: true,
} as const;

const counts = { refused: 0, grace: 0 };

export type WholeRowVerdict = 'allow' | 'grace' | 'refuse';

export function checkWholeRowWrite(opts: {
  table: unknown;
  operation: unknown;
  headers: Record<string, unknown> | undefined;
  now?: number;
  cutoff?: number;
}): WholeRowVerdict {
  if (!isRetiredWrite(opts.table, opts.operation)) return 'allow';
  if (hasCurrentMarker(opts.headers)) return 'allow';
  const now = opts.now ?? Date.now();
  const verdict: WholeRowVerdict = now >= (opts.cutoff ?? cutoffMs()) ? 'refuse' : 'grace';
  const n = verdict === 'refuse' ? ++counts.refused : ++counts.grace;
  console.warn('whole-row write from an old app version:', JSON.stringify({
    verdict,
    table: opts.table,
    operation: opts.operation,
    count: n,
  }));
  return verdict;
}

/** For tests: the per-instance counters. */
export function wholeRowCounts(): { refused: number; grace: number } {
  return { ...counts };
}
