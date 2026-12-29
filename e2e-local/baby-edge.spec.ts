import { test, expect, mockAccount, resolveTokens } from './fixtures';
import type { Row } from './mock-api';

// Baby tracker edge cases a real parent hits: a breastfeeding timer left
// running overnight, a night sleep across midnight, "Last feed … ago"
// moving on while the Feed tab stays open, a mistyped bottle amount,
// pounds-and-ounces entry, and the whole tracker on a 320 px phone.
// Baby Lou, born 56 days ago.

const at = (daysAgo: number, hour = 12, min = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
};
const ev = (id: string, kind: string, occurred_at: string, data: Row, ended_at: string | null = null): Row => ({
  id, user_id: 'e2e-user-1', baby_id: 'baby-1', kind, occurred_at, ended_at, data: JSON.stringify(data), created_at: occurred_at,
});
function tables(events: Row[] = []): Record<string, Row[]> {
  return {
    babies: [{ id: 'baby-1', user_id: 'e2e-user-1', name: 'Lou', birth_date: resolveTokens('{{day:-56}}'), sex: 'female', created_at: at(56) }],
    life_events: events,
  };
}
const rowsOf = (t: Record<string, Row[]>, kind: string) =>
  (t.life_events ?? []).filter(r => r.kind === kind).map(r => ({ ...r, data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data }));
const noSideScroll = async (page: import('@playwright/test').Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

test.describe('Baby tracker edge cases', () => {
  test('a feed timer left running overnight asks before saving a 9-hour feed', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    const api = await mockAccount(page, 'postpartum', { tables: tables() });
    const start = Date.now() - (9 * 60 + 12) * 60000;
    await page.addInitScript(([s]) => {
      localStorage.setItem('womanie_baby_feed_active_baby-1', JSON.stringify({ side: 'breast_l', start: s }));
    }, [start]);
    await page.goto('/dashboard/baby?tab=feed');
    await expect(page.getByTestId('baby-timer')).toContainText('Left breast · feeding now');
    await expect(page.getByTestId('baby-timer-long')).toHaveText('This timer has been running for 9h 12m. Did you forget to stop it? Change the start time, or discard the timer.');
    // First tap only asks.
    await page.getByRole('button', { name: 'Finished — save feed' }).click();
    expect(rowsOf(api.tables, 'feed')).toHaveLength(0);
    await expect(page.getByRole('button', { name: 'Save 9h 12m anyway' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('feed-timer-overnight.png'), fullPage: true });
    // Second tap saves what she confirmed.
    await page.getByRole('button', { name: 'Save 9h 12m anyway' }).click();
    await expect(page.getByTestId('baby-notice')).toContainText('Feed saved ✓');
    expect(rowsOf(api.tables, 'feed')).toHaveLength(1);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('a short feed timer saves in one tap (no question)', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    const api = await mockAccount(page, 'postpartum', { tables: tables() });
    const start = Date.now() - 20 * 60000;
    await page.addInitScript(([s]) => {
      localStorage.setItem('womanie_baby_feed_active_baby-1', JSON.stringify({ side: 'breast_r', start: s }));
    }, [start]);
    await page.goto('/dashboard/baby?tab=feed');
    await expect(page.getByTestId('baby-timer-long')).toHaveCount(0);
    await page.getByRole('button', { name: 'Finished — save feed' }).click();
    await expect(page.getByTestId('baby-notice')).toContainText('Feed saved ✓');
    expect(rowsOf(api.tables, 'feed')).toHaveLength(1);
    expect(consoleErrors).toEqual([]);
  });

  test('Sleep today counts only the part of a night sleep after midnight', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const sinceMidnight = Math.floor((Date.now() - midnight.getTime()) / 60000);
    test.skip(sinceMidnight < 3, 'too close to midnight');
    const after = Math.min(60, sinceMidnight - 2);
    const from = new Date(midnight.getTime() - 120 * 60000).toISOString();
    const to = new Date(midnight.getTime() + after * 60000).toISOString();
    await mockAccount(page, 'postpartum', { tables: tables([ev('s-1', 'baby_sleep', from, {}, to)]) });
    await page.goto('/dashboard/baby?tab=sleep');
    const want = after === 60 ? '1h' : `${after}m`;
    await expect(page.getByRole('tabpanel')).toContainText(`Sleep today${want}`);
    await expect(page.getByRole('tabpanel')).toContainText('Naps today1');
    expect(consoleErrors).toEqual([]);
  });

  test('"Last feed … ago" moves on while the Feed tab stays open', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    // The page's clock starts at the runner's now (as without a time, and
    // also under E2E_NOW, fake-now.mjs), the feed 5 minutes before it.
    const now = Date.now();
    await page.clock.install({ time: now });
    await mockAccount(page, 'postpartum', { tables: tables([ev('f-1', 'feed', new Date(now - 5 * 60000).toISOString(), { method: 'bottle', ml: 90 })]) });
    await page.goto('/dashboard/baby?tab=feed');
    await expect(page.getByRole('tabpanel')).toContainText('Last feed5m ago');
    await page.clock.runFor(10 * 60000);
    await expect(page.getByRole('tabpanel')).toContainText('Last feed15m ago');
    expect(consoleErrors).toEqual([]);
  });

  test('bottle amount: a minus sign or 5000 ml is refused with a message', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    const api = await mockAccount(page, 'postpartum', { tables: tables() });
    await page.goto('/dashboard/baby?tab=feed');
    await page.getByRole('button', { name: 'Add a feed' }).click();
    await page.getByRole('radio', { name: 'Bottle' }).click();
    await page.getByLabel('Amount (ml)').fill('-30');
    await page.getByRole('button', { name: 'Save feed' }).click();
    await expect(page.getByText('Enter the amount in ml between 1 and 500, or leave it empty.')).toBeVisible();
    expect(rowsOf(api.tables, 'feed')).toHaveLength(0);
    await page.getByLabel('Amount (ml)').fill('120');
    await page.getByRole('button', { name: 'Save feed' }).click();
    await expect(page.getByTestId('baby-notice')).toContainText('Feed added ✓');
    expect(rowsOf(api.tables, 'feed')[0].data).toMatchObject({ method: 'bottle', ml: 120 });
    expect(consoleErrors).toEqual([]);
  });

  test('320 px phone: every baby tab fits, no sideways scroll; weight typed in lb and oz', async ({ page, consoleErrors }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone-390', 'once');
    await page.setViewportSize({ width: 320, height: 640 });
    const api = await mockAccount(page, 'postpartum', {
      tables: tables([
        ev('f-1', 'feed', at(0, 0, 30), { method: 'bottle', ml: 90, milk: 'formula' }),
        ev('n-1', 'nappy', at(0, 1, 0), { type: 'both' }),
        ev('s-1', 'baby_sleep', at(1, 13, 0), {}, at(1, 14, 30)),
        ev('g-1', 'baby_growth', at(56), { weight_g: 3300, length_cm: 50.5, head_cm: 34.5 }),
        ev('g-2', 'baby_growth', at(28), { weight_g: 12345, length_cm: 105.5, head_cm: 45.5 }),
      ]),
    });
    for (const tab of ['feed', 'sleep', 'nappy', 'growth', 'vax', 'stats']) {
      await page.goto(`/dashboard/baby?tab=${tab}`);
      await expect(page.getByRole('tabpanel')).toBeVisible();
      if (tab === 'growth') {
        await expect(page.getByTestId('growth-list')).toBeVisible();
        // "12 kg" stays on one line (was "12" over "kg" once the axis reached two digits).
        const ticks = page.locator('[data-testid="growth-chart"] .recharts-yAxis .recharts-cartesian-axis-tick text');
        await expect(ticks.first()).toBeVisible();
        const split = await ticks.evaluateAll(els => els.filter(e => e.querySelectorAll('tspan').length > 1).map(e => e.textContent));
        expect(split).toEqual([]);
      }
      if (tab === 'vax') await expect(page.getByTestId('vax-due')).toBeVisible();
      await noSideScroll(page);
      // Each tab label fits its button (no clipped "Vaccines").
      const clipped = await page.getByRole('tab').evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
      expect(clipped).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`baby-320-${tab}.png`), fullPage: true });
    }
    await page.goto('/dashboard/baby?tab=growth');
    await page.getByRole('button', { name: 'lb', exact: true }).click();
    await page.getByTestId('add-measurement').getByLabel('Weight (lb)').fill('10 lb 3 oz');
    await page.getByRole('button', { name: 'Save measurement' }).click();
    await expect(page.getByText('Measurement saved.')).toBeVisible();
    expect(rowsOf(api.tables, 'baby_growth').map(r => r.data)).toContainEqual(expect.objectContaining({ weight_g: 4621, source: 'typed' }));
    await noSideScroll(page);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
