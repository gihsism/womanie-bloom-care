import { describe, it, expect, vi, afterEach } from 'vitest';
import { rankedTodayItems, TODAY_LOAD_FAILED, IVF_EMERGENCY_ROW, type TodaySignals } from './todayItems';
import { yesterdayPillUnanswered } from './pillLog';
import { urgentLabTitles, fetchJsonOrNull, URGENT_LAB_DAYS } from '@/hooks/useTodaySignals';

// Review of the Today rows QA (2026-12-22): decisions (a) urgent order,
// (b) 30-day urgent lab row, (c) missed pill on the first break day,
// (d) postpartum mood check from the birth; wording of the failed state.

const NOW = new Date(2026, 11, 22, 10, 0);
const ids = (mode: Parameters<typeof rankedTodayItems>[0], s: TodaySignals) => rankedTodayItems(mode, { now: NOW, ...s }).map(r => r.id);
const DAY = 86_400_000;

describe('(a) order inside the urgent group', () => {
  it('IVF: a 144 sign and a clinic sign both come before a critical lab result', () => {
    expect(ids('ivf', { urgentResults: ['hCG'], ivfWarningSign: true, ivfWarningKind: 'emergency' })).toEqual(['ivf-warning', 'urgent-result']);
    expect(rankedTodayItems('ivf', { now: NOW, ivfWarningSign: true, ivfWarningKind: 'emergency' })[0].label).toBe(IVF_EMERGENCY_ROW);
    expect(ids('ivf', { urgentResults: ['hCG'], ivfWarningSign: true, ivfWarningKind: 'clinic' })).toEqual(['ivf-warning', 'urgent-result']);
  });
  it('after the birth: chest pain (144), and a same-day flag, before the lab row', () => {
    expect(ids('postpartum', { urgentResults: ['Haemoglobin'], recoveryRedFlags: ['chest'] })).toEqual(['recovery-red-flag', 'urgent-result']);
    expect(ids('postpartum', { urgentResults: ['Haemoglobin'], recoveryRedFlags: ['breast'] })).toEqual(['recovery-red-flag', 'urgent-result']);
  });
  it('contraception: the critical result before an overdue injection', () => {
    expect(ids('contraception', { urgentResults: ['Potassium'], contraceptionDue: [{ id: 'contra-injection', label: 'Injection overdue', urgent: true, overdue: true }] }))
      .toEqual(['urgent-result', 'contra-injection']);
  });
});

describe('(b) the urgent lab row lasts 30 days from the reading', () => {
  const now = NOW.getTime();
  it('30 days: urgent; 32 days: not; no date: urgent', () => {
    expect(URGENT_LAB_DAYS).toBe(30);
    expect(urgentLabTitles([{ title: 'K', at: now - 30 * DAY }], now)).toEqual(['K']);
    expect(urgentLabTitles([{ title: 'K', at: now - 32 * DAY }], now)).toEqual([]);
    expect(urgentLabTitles([{ title: 'K', at: null }], now)).toEqual(['K']);
  });
  it('an old critical result is still counted in "results to talk to your doctor about"', () => {
    expect(ids('menopause', { urgentResults: [], flaggedResults: 1 })).toEqual(['flagged-results']);
  });
});

describe('(c) missed pill on the first pill-free day', () => {
  const pill = (packDay: number, lastHormoneDay: number, takenYesterday: boolean) =>
    ({ reminderTime: '00:00', takenToday: false, takenYesterday, packDay, lastHormoneDay });
  it('21/7: day 22 asks about day 21; day 23 does not; no "today" row in the break', () => {
    const r22 = rankedTodayItems('contraception', { now: NOW, pill: pill(22, 21, false) });
    expect(r22.map(r => [r.id, r.label])).toEqual([['pill-missed', "Yesterday's pill not ticked. Missed it?"]]);
    expect(ids('contraception', { pill: pill(22, 21, true) })).toEqual([]);
    expect(ids('contraception', { pill: pill(23, 21, false) })).toEqual([]);
  });
  it('24/4: day 25 asks about day 24; day 26 does not; day 24 is an active day', () => {
    expect(ids('contraception', { pill: pill(25, 24, false) })).toEqual(['pill-missed']);
    expect(ids('contraception', { pill: pill(26, 24, false) })).toEqual([]);
    expect(rankedTodayItems('contraception', { now: NOW, pill: pill(24, 24, true) })[0].label).toMatch(/^Today's pill not ticked yet/);
  });
  it('the card asks the same (yesterdayPillUnanswered)', () => {
    const rows = [{ signal_date: '2026-12-19', notes: 'Pill: on-time' }];
    expect(yesterdayPillUnanswered(rows, 22, NOW, 21)).toBe(true);
    expect(yesterdayPillUnanswered(rows, 23, NOW, 21)).toBe(false);
    expect(yesterdayPillUnanswered(rows, 25, NOW, 24)).toBe(true);
    expect(yesterdayPillUnanswered(rows, 26, NOW, 24)).toBe(false);
  });
});

describe('(d) after the birth the mood check counts from the birth', () => {
  const daysAgo = (n: number) => new Date(2026, 11, 22 - n);
  it('a check taken in pregnancy does not count; the first prompt comes 14 days after the birth', () => {
    expect(ids('postpartum', { postpartumBirth: daysAgo(10), postpartumWeeks: 1, lastMoodCheck: daysAgo(12) })).toEqual([]);
    expect(ids('postpartum', { postpartumBirth: daysAgo(10), postpartumWeeks: 1, lastMoodCheck: null })).toEqual([]);
    expect(ids('postpartum', { postpartumBirth: daysAgo(14), postpartumWeeks: 2, lastMoodCheck: daysAgo(16) })).toEqual(['mood-check']);
  });
  it('a check after the birth: due again 14 days later', () => {
    expect(ids('postpartum', { postpartumBirth: daysAgo(30), postpartumWeeks: 4, lastMoodCheck: daysAgo(10) })).toEqual([]);
    expect(ids('postpartum', { postpartumBirth: daysAgo(30), postpartumWeeks: 4, lastMoodCheck: daysAgo(14) })).toEqual(['mood-check']);
  });
  it('birth date unknown (read answered, none on file): the prompt still shows', () => {
    expect(ids('postpartum', { lastMoodCheck: null, postpartumBirth: null })).toEqual(['mood-check']);
  });
});

describe('failed state wording and the fetch timeout', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('says it will try again', () => {
    expect(TODAY_LOAD_FAILED).toBe("We couldn't check what's due today just now. We'll try again in a few minutes.");
  });
  it('a read that does not answer in time counts as failed', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    expect(await fetchJsonOrNull('/api/me/appointments', 20)).toBeNull();
  });
});
