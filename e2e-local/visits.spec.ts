import type { Page } from '@playwright/test';
import { test, expect, mockAccount, accountFor, anyTodayRow } from './fixtures';

// Visits QA (2026-11-28): Home's visit rows follow the clock while Home
// stays open; abroad, the Visits list and Home's visit row name the Swiss
// day of a visit (the time next to it is Swiss time); Visits and the prep
// sheet fit a 320 px phone.

const today = (page: Page) => page.getByRole('region', { name: 'Today', exact: true });
const visitAt = (at: Date) => {
  const { appointments } = accountFor('menstrual-cycle');
  return [{ ...appointments[0], id: 'apt-clock', scheduled_at: at.toISOString(), duration: 30 }];
};
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

test.describe('Home visit rows while Home stays open', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'phone-390', 'once'); });

  test('"Visit today" goes once the visit is over', async ({ page, consoleErrors }) => {
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    await page.clock.install({ time: noon });
    const start = new Date(noon.getTime() - 10 * 60_000);
    const api = await mockAccount(page, 'menstrual-cycle', { appointments: visitAt(start) });
    await page.goto('/dashboard');
    await expect(today(page).getByRole('link', { name: `Visit today at ${hhmm(start)}` })).toBeVisible();
    // 12:25: the 11:50-12:20 visit is over.
    await page.clock.runFor(25 * 60_000);
    await expect(anyTodayRow(page, /^Visit today at /)).toHaveCount(0);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("tomorrow's visit becomes today's after midnight", async ({ page, consoleErrors }) => {
    const late = new Date();
    late.setHours(23, 30, 0, 0);
    await page.clock.install({ time: late });
    const visit = new Date(late);
    visit.setDate(visit.getDate() + 1);
    visit.setHours(9, 0, 0, 0);
    const api = await mockAccount(page, 'menstrual-cycle', { appointments: visitAt(visit) });
    await page.goto('/dashboard');
    await expect(today(page).getByRole('link', { name: 'Visit tomorrow at 09:00' })).toBeVisible();
    await page.clock.runFor(40 * 60_000);
    await expect(today(page).getByRole('link', { name: 'Visit today at 09:00' })).toBeVisible();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('a visit running across midnight stays on Home, as it stays "now" on Visits', async ({ page, consoleErrors }) => {
    // QA 2026-12-25: at 00:15 the 23:45-00:45 visit had gone from Home
    // while Visits still showed it as "now".
    const t = new Date();
    t.setHours(0, 15, 0, 0);
    await page.clock.install({ time: t });
    const start = new Date(t.getTime() - 30 * 60_000);
    const [v] = visitAt(start);
    const api = await mockAccount(page, 'menstrual-cycle', { appointments: [{ ...v, duration: 60 }] });
    await page.goto('/dashboard');
    await expect(today(page).getByRole('link', { name: 'Visit now, started at 23:45' })).toBeVisible();
    await page.goto('/dashboard/appointments');
    await expect(page.getByText('Your next visit', { exact: true })).toBeVisible();
    await expect(page.getByText(/· 23:45 · now/)).toBeVisible();
    await page.goto('/dashboard');
    await expect(today(page).getByRole('link', { name: 'Visit now, started at 23:45' })).toBeVisible();
    // 00:46: the visit is over and the row goes.
    await page.clock.runFor(31 * 60_000);
    await expect(anyTodayRow(page, /^Visit /)).toHaveCount(0);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

/** The instant at which Zurich's wall clock shows `days` from today at h:00. */
function zurichAt(base: Date, days: number, h: number): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(base).map(p => [p.type, p.value]));
  const guess = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + days, h);
  // Zurich is UTC+1 or UTC+2: take the one that reads back as h:00.
  for (const off of [1, 2]) {
    const t = new Date(guess - off * 3_600_000);
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: '2-digit', hourCycle: 'h23' }).format(t);
    if (Number(hour) === h) return t;
  }
  return new Date(guess - 3_600_000);
}

test.describe('Visits abroad (device in Tokyo)', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'phone-390', 'once'); });

  test('the day of a visit is the Swiss day, like its time', async ({ page, consoleErrors }) => {
    // 10:00 in Zurich (18:00 in Tokyo); the visit is tomorrow 17:00 Swiss
    // time, which is already 01:00 the day after in Tokyo.
    const now = zurichAt(new Date(), 0, 10);
    await page.clock.install({ time: now });
    const api = await mockAccount(page, 'menstrual-cycle', { appointments: visitAt(zurichAt(now, 1, 17)) });
    await page.goto('/dashboard/appointments');
    await expect(page.getByText(/^Tomorrow · 17:00 \(Swiss time\) · in /)).toBeVisible();
    // The prep sheet prints the same Swiss time, labelled.
    await page.getByTestId('visit-prep-sheet-link').click();
    await expect(page.getByTestId('visit-prep-sheet')).toContainText(/Visit on \d{1,2} \w{3} \d{4} at 17:00 \(Swiss time\) with Dr\. Anna Keller/);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("Home's visit row says the same Swiss day and time", async ({ page, consoleErrors }) => {
    // Same visit: tomorrow 17:00 in Zurich, 01:00 the day after in Tokyo.
    const now = zurichAt(new Date(), 0, 10);
    await page.clock.install({ time: now });
    const api = await mockAccount(page, 'menstrual-cycle', { appointments: visitAt(zurichAt(now, 1, 17)) });
    await page.goto('/dashboard');
    await expect(today(page).getByRole('link', { name: 'Visit tomorrow at 17:00 (Swiss time)' })).toBeVisible();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

test.describe('320 px phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'phone-390', 'once'); });

  const noSidewaysScroll = async (page: Page) => {
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll).toBeLessThanOrEqual(client);
  };

  test('Visits and the prep sheet fit without sideways scroll', async ({ page, consoleErrors }, testInfo) => {
    const api = await mockAccount(page, 'menstrual-cycle');
    await page.goto('/dashboard/appointments');
    await expect(page.getByTestId('visit-prep-sheet-link')).toBeVisible();
    await noSidewaysScroll(page);
    // The doctor's name is readable (not cut to "Dr. ...") and the visit
    // line is not squeezed to a word per line by the action buttons.
    const name = page.getByRole('link', { name: 'Dr. Anna Keller', exact: true });
    expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const when = page.getByText(/ · in \d+ days/).first();
    expect((await when.boundingBox())!.width).toBeGreaterThan(150);
    await page.screenshot({ path: testInfo.outputPath('visits-320.png'), fullPage: true });
    await page.getByTestId('visit-prep-sheet-link').click();
    await expect(page.getByTestId('visit-prep-sheet')).toBeVisible();
    await expect(page.locator('[data-section="results"]')).toBeVisible();
    await noSidewaysScroll(page);
    await page.screenshot({ path: testInfo.outputPath('prep-sheet-320.png'), fullPage: true });
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
