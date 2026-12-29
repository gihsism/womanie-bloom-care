import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ymdDaysAgo, ymdMonthsAgo } from './text-date';

describe('text-date cut-offs', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  it('days ago', () => {
    expect(ymdDaysAgo(14, now)).toBe('2026-12-10');
    expect(ymdDaysAgo(90, now)).toBe('2026-09-25');
  });
  it('months ago, across a year and clamped to the month end', () => {
    expect(ymdMonthsAgo(24, now)).toBe('2024-12-24');
    expect(ymdMonthsAgo(13, now)).toBe('2025-11-24');
    expect(ymdMonthsAgo(1, new Date('2026-03-31T00:00:00Z'))).toBe('2026-02-28');
  });
});

// These columns are TEXT ('YYYY-MM-DD') in the live database. Comparing one
// with NOW()/CURRENT_DATE fails with 42883 (no text >= timestamptz operator)
// and broke the doctor's chart, Trends tab and day list (QA 2026-12-24).
// Unit tests mock sql, so only this source check catches a new one.
const TEXT_DATE_COLUMNS = ['period_start_date', 'period_end_date', 'signal_date', 'date_recorded'];

function apiSources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules') continue;
    if (statSync(p).isDirectory()) apiSources(p, out);
    else if (name.endsWith('.ts') && !name.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

describe('no text date column compared with NOW() in API SQL', () => {
  const root = join(__dirname, '..');
  const re = new RegExp(
    `\\b(${TEXT_DATE_COLUMNS.join('|')})\\s*(>=|<=|<|>|=)\\s*(now\\(\\)|current_date|current_timestamp)`,
    'i',
  );
  it.each(apiSources(root).map(f => [f.slice(root.length + 1), f]))('%s', (_name, file) => {
    const hits = readFileSync(file, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l) && re.test(l));
    expect(hits).toEqual([]);
  });
});
