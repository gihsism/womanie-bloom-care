import { describe, it, expect } from 'vitest';
import { straw10Stage, MIN_PERIODS_FOR_REGULAR } from './straw10Stage';

// Fixed reference point: 2026-12-15 (today's date in UTC).
const NOW = new Date(2026, 11, 15);

// Build a period record whose start date is `months` calendar months before NOW.
// date-fns' differenceInMonths is used inside straw10Stage, so we mirror it.
function periodAt(monthsAgo: number): { period_start_date: string } {
  const d = new Date(NOW.getFullYear(), NOW.getMonth() - monthsAgo, NOW.getDate());
  return { period_start_date: d.toISOString().slice(0, 10) };
}

// Build a period whose start date is `days` before a given anchor date.
function periodDaysBefore(anchor: Date, days: number): { period_start_date: string } {
  const d = new Date(anchor.getTime() - days * 86_400_000);
  return { period_start_date: d.toISOString().slice(0, 10) };
}

const noFsh = { menopausalFsh: false, mode: 'menopause', now: NOW };
const fsh    = { menopausalFsh: true,  mode: 'menopause', now: NOW };
const post   = { menopausalFsh: false, mode: 'post-menopause', now: NOW };

describe('straw10Stage — no records', () => {
  it('returns unknown when there are no period records', () => {
    const r = straw10Stage([], noFsh);
    expect(r.stage).toBe('unknown');
    expect(r.monthsSinceLastPeriod).toBeNull();
  });

  it('invalid dates are filtered out and treated as no records', () => {
    const r = straw10Stage([{ period_start_date: 'not-a-date' }], noFsh);
    expect(r.stage).toBe('unknown');
  });
});

describe('straw10Stage — no-period-for-12-months rule (no FSH)', () => {
  it('exactly 12 months since last period → +1a (first year of postmenopause)', () => {
    const r = straw10Stage([periodAt(12)], noFsh);
    expect(r.stage).toBe('+1a');
    expect(r.monthsSinceLastPeriod).toBe(12);
  });

  // Regression guard: before the fix, 13-72 months mapped to +1a instead of +1b.
  it('13 months since last period → +1b (year 1-6, not first year)', () => {
    const r = straw10Stage([periodAt(13)], noFsh);
    expect(r.stage).toBe('+1b');
  });

  // QA 2026-12-21: STRAW+10 +1b is the second year only; +1c runs to 5-8 years.
  it('24 months since last period → +1b (second year)', () => {
    expect(straw10Stage([periodAt(24)], noFsh).stage).toBe('+1b');
  });

  it('36 months (3 years) since last period → +1c', () => {
    const r = straw10Stage([periodAt(36)], noFsh);
    expect(r.stage).toBe('+1c');
  });

  it('72 months (6 years) since last period → +1c', () => {
    const r = straw10Stage([periodAt(72)], noFsh);
    expect(r.stage).toBe('+1c');
  });

  it('97 months (beyond 8 years) since last period → +2', () => {
    const r = straw10Stage([periodAt(97)], noFsh);
    expect(r.stage).toBe('+2');
  });
});

describe('straw10Stage — FSH-accelerated path', () => {
  // QA 2026-12-21: STRAW+10 lists FSH > 25 IU/L under -1; the final period
  // is only known after 12 months, so a period within 12 months is -1.
  it('FSH elevated, 6 months since last period → -1', () => {
    const r = straw10Stage([periodAt(6)], fsh);
    expect(r.stage).toBe('-1');
  });

  it('FSH elevated, 11 months since last period → -1', () => {
    const r = straw10Stage([periodAt(11)], fsh);
    expect(r.stage).toBe('-1');
  });

  it('FSH elevated, exactly 12 months since last period → +1a (boundary)', () => {
    const r = straw10Stage([periodAt(12)], fsh);
    expect(r.stage).toBe('+1a');
  });

  it('FSH elevated, 13 months since last period → +1b', () => {
    const r = straw10Stage([periodAt(13)], fsh);
    expect(r.stage).toBe('+1b');
  });

  it('FSH elevated, 48 months since last period → +1c', () => {
    const r = straw10Stage([periodAt(48)], fsh);
    expect(r.stage).toBe('+1c');
  });
});

describe('straw10Stage — post-menopause mode: recent-bleed', () => {
  it('recent period (<12 months) in post-menopause mode → recent-bleed', () => {
    const r = straw10Stage([periodAt(3)], post);
    expect(r.stage).toBe('recent-bleed');
  });

  it('period 11 months ago in post-menopause mode → recent-bleed', () => {
    const r = straw10Stage([periodAt(11)], post);
    expect(r.stage).toBe('recent-bleed');
  });

  it('period 12 months ago in post-menopause mode → not recent-bleed (12-month rule applies)', () => {
    const r = straw10Stage([periodAt(12)], post);
    expect(r.stage).not.toBe('recent-bleed');
    expect(r.stage).toBe('+1a');
  });
});

describe('straw10Stage — cycle-gap analysis (menopause page)', () => {
  it('fewer than 3 logged periods → too-few (menopause mode)', () => {
    // (A 60+ day gap between two periods is already -1, so these are a month apart.)
    const r = straw10Stage([periodAt(2), periodAt(1)], noFsh);
    expect(r.stage).toBe('too-few');
    expect(r.rationale).toMatch(String(MIN_PERIODS_FOR_REGULAR));
  });

  it('3 periods with a gap >= 60 days → -1 (late transition)', () => {
    // Anchor at "now - 2 months" and place two more periods further back.
    const anchor = new Date(NOW.getFullYear(), NOW.getMonth() - 2, NOW.getDate());
    const records = [
      periodDaysBefore(anchor, 100), // 100d before anchor
      periodDaysBefore(anchor, 30),  // 30d before anchor (gap: 70d ≥ 60)
      { period_start_date: anchor.toISOString().slice(0, 10) },
    ];
    const r = straw10Stage(records, noFsh);
    expect(r.stage).toBe('-1');
  });

  it('3 periods with cycle-length SD >= 7 days → -2 (early transition)', () => {
    // Gaps: 20, 40 days (SD = √(((-10)²+(10)²)/2) = √100 = 10 ≥ 7)
    // Last period 10 days ago: 60+ days since the last one is -1 (QA 2026-12-21).
    const anchor = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 10);
    const records = [
      periodDaysBefore(anchor, 60),  // gap to next: 20d
      periodDaysBefore(anchor, 40),  // gap to next: 40d
      { period_start_date: anchor.toISOString().slice(0, 10) },
    ];
    const r = straw10Stage(records, noFsh);
    expect(r.stage).toBe('-2');
    expect(r.rationale).toMatch(/variability/i);
  });

  it('3 regular periods (SD < 7 days) on the menopause page → -3b', () => {
    // Gaps: 28, 29 days (SD ≈ 0.5 < 7)
    const anchor = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 10);
    const records = [
      periodDaysBefore(anchor, 57),  // gap: 28d
      periodDaysBefore(anchor, 29),  // gap: 29d
      { period_start_date: anchor.toISOString().slice(0, 10) },
    ];
    const r = straw10Stage(records, noFsh);
    expect(r.stage).toBe('-3b');
  });

  it('3 regular periods in post-menopause mode → recent-bleed (contradicts stage)', () => {
    // The post-menopause mode takes precedence over the cycle-gap check
    // when any period was logged in the last 12 months.
    const anchor = new Date(NOW.getFullYear(), NOW.getMonth() - 1, NOW.getDate());
    const records = [
      periodDaysBefore(anchor, 57),
      periodDaysBefore(anchor, 29),
      { period_start_date: anchor.toISOString().slice(0, 10) },
    ];
    const r = straw10Stage(records, { ...post, menopausalFsh: false });
    expect(r.stage).toBe('recent-bleed');
  });
});

describe('straw10Stage — monthsSinceLastPeriod is always set when records exist', () => {
  it('returns the months value for any non-empty record set', () => {
    const r = straw10Stage([periodAt(5)], noFsh);
    expect(r.monthsSinceLastPeriod).toBe(5);
  });
});
