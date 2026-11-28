import type { Page } from '@playwright/test';
import { format, subMonths, setDate } from 'date-fns';
import { test, expect, mockAccount, resolveTokens } from './fixtures';
import type { Row } from './mock-api';

// Period tracking QA (2026-11-28): logging a late period from Home really
// logs it (and Home's late row / card go at once), the calendar stops
// showing a period she removed, a month she forgot to log is saved with an
// end, and calendar days have names a screen reader can use.

const today = (page: Page) => page.getByRole('region', { name: 'Today', exact: true });
const period = (start: number, end: number | null): Row => resolveTokens({
  id: `per-${start}`, user_id: 'e2e-user-1', period_start_date: `{{day:${start}}}`,
  period_end_date: end == null ? null : `{{day:${end}}}`, cycle_length: 28,
});
const todayKey = resolveTokens('{{day:0}}');

test.describe('Period tracking', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'phone-390', 'once'); });

  test('Home: "Period 6 days late? Log it if it started" logs the period', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'menstrual-cycle', { tables: { period_tracking: [period(-34, -30)] } });
    await page.goto('/dashboard');
    await expect(page.getByTestId('period-late-card')).toContainText('Your period is 6 days later than predicted');
    await today(page).getByRole('button', { name: /^Period 6 days late\? Log it if it started/ }).click();
    const flow = page.getByRole('group', { name: 'Period flow' });
    await flow.getByRole('button', { name: 'Medium' }).click();
    await expect(flow.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Save today's log/ }).click();
    await expect(page.getByText(/with today as your period start/).first()).toBeVisible();
    const rows = api.tables.period_tracking as Row[];
    expect(rows.filter(r => r.period_start_date === todayKey)).toHaveLength(1);
    expect(rows.find(r => r.period_start_date === todayKey)?.period_end_date).toBeNull();
    // Home updates without leaving the page.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('period-late-card')).toHaveCount(0);
    await expect(today(page).getByRole('button', { name: /Period \d+ days? late/ })).toHaveCount(0);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Home: logging day 2 of the same period does not log another one', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'menstrual-cycle', { tables: { period_tracking: [period(-1, null)] } });
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Log today' }).first().click();
    await page.getByRole('group', { name: 'Period flow' }).getByRole('button', { name: 'Heavy' }).click();
    await page.getByRole('button', { name: /Save today's log/ }).click();
    await expect(page.getByText('Today is logged.').first()).toBeVisible();
    expect(api.tables.period_tracking).toHaveLength(1);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Calendar: removing her only period empties the calendar', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'menstrual-cycle', { tables: { period_tracking: [period(0, null)] } });
    await page.goto('/dashboard/stage');
    const day = page.getByRole('button', { name: new RegExp(`^${format(new Date(), 'EEE d MMM')}, today, period`) });
    await expect(day).toHaveAttribute('aria-current', 'date');
    await day.click();
    await page.getByRole('button', { name: /Period day/ }).click();
    await expect(page.getByText('Start tracking your cycle')).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`^${format(new Date(), 'EEE d MMM')}, today$`) })).toBeVisible();
    expect(api.tables.period_tracking).toHaveLength(0);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Calendar: a month she forgot to log is saved with an end, not as a period running for weeks', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'menstrual-cycle', { tables: { period_tracking: [period(-5, -1)] } });
    await page.goto('/dashboard/stage');
    await page.getByRole('button', { name: 'Previous month' }).click();
    const past = setDate(subMonths(new Date(), 1), 10);
    await page.getByRole('button', { name: new RegExp(`^${format(past, 'EEE d MMM')}`) }).click();
    await page.getByRole('button', { name: /My period started/ }).click();
    await expect(page.getByText('Period added').first()).toBeVisible();
    const added = (api.tables.period_tracking as Row[]).find(r => r.period_start_date === format(past, 'yyyy-MM-dd'));
    expect(added?.period_end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByText(/seems longer than usual/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: new RegExp(`^${format(past, 'EEE d MMM')}, period`) })).toBeVisible();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Calendar: a period she never ended does not block logging the next one', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'menstrual-cycle', { tables: { period_tracking: [period(-30, null)] } });
    await page.goto('/dashboard/stage');
    await page.getByRole('button', { name: new RegExp(`^${format(new Date(), 'EEE d MMM')}, today`) }).click();
    await page.getByRole('button', { name: /My period started/ }).click();
    const rows = api.tables.period_tracking as Row[];
    // Closed at her usual length (the days the calendar showed).
    await expect.poll(() => rows.find(r => r.id === 'per--30')?.period_end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rows).toHaveLength(2);
    expect(rows.find(r => r.period_start_date === todayKey)?.period_end_date).toBeNull();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
