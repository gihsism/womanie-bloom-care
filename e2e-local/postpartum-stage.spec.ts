import { test, expect, mockAccount, resolveTokens } from './fixtures';
import type { Row } from './mock-api';

// The mother's own after-birth page (/dashboard/stage, "After birth"):
// the hero counts from the birth, the recovery milestones, the weekly
// recovery check-in, the mood check (EPDS) and the pelvic floor log.

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const baby = (id: string, name: string, bornDaysAgo: number, createdDaysAgo: number): Row => ({
  id, user_id: 'e2e-user-1', name, birth_date: resolveTokens(`{{day:-${bornDaysAgo}}}`), sex: 'female', created_at: daysAgo(createdDaysAgo),
});
const noSideScroll = async (page: import('@playwright/test').Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

test.describe('After birth: the mother\'s page', () => {
  test('with an older child saved first, the page counts from the new baby, as Home does', async ({ page, consoleErrors }) => {
    // Mia (born ~2 years ago) was added first, then Lou (born 20 days ago).
    // The page used to take the first baby saved and said "100 weeks postpartum".
    const api = await mockAccount(page, 'postpartum', {
      tables: { babies: [baby('baby-old', 'Mia', 700, 400), baby('baby-1', 'Lou', 20, 19)], birth_records: [] },
    });
    await page.goto('/dashboard/stage');
    await expect(page.getByRole('heading', { name: '2 weeks postpartum' })).toBeVisible();
    await expect(page.getByTestId('recovery-checkin')).toContainText('Week 3 of 12');
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('recovery milestones count only the ones she ticked, not the ones whose weeks went by', async ({ page, consoleErrors }) => {
    // 30 weeks after the birth, nothing ticked: it said "9/9 done".
    const api = await mockAccount(page, 'postpartum', {
      tables: { babies: [baby('baby-1', 'Lou', 210, 209)], birth_records: [] },
    });
    await page.goto('/dashboard/stage');
    const card = page.getByTestId('recovery-milestones');
    await expect(card).toContainText('0/9 done');
    await card.getByText(/Already past \/ done/).click();
    await card.getByRole('button', { name: 'Mark "Postnatal check-up for you (weeks 6–10)" done' }).click();
    await expect(card).toContainText('1/9 done');
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('a birth date in the future is refused with a reason, not silently ignored', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'postpartum', { tables: { babies: [], birth_records: [] } });
    await page.goto('/dashboard/stage');
    await page.getByRole('button', { name: 'Set birth date' }).click();
    const input = page.getByLabel("Baby's birth date");
    await input.fill(resolveTokens('{{day:3}}'));
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toContainText('The birth date cannot be in the future.');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await input.fill(resolveTokens('{{day:-10}}'));
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: '1 week postpartum' })).toBeVisible();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('pelvic floor: each remove button says which set it removes', async ({ page, consoleErrors }) => {
    const api = await mockAccount(page, 'postpartum', { tables: { babies: [baby('baby-1', 'Lou', 20, 19)], birth_records: [] } });
    await page.goto('/dashboard/stage');
    await page.getByRole('button', { name: 'Log set' }).click();
    await page.getByText("Today's entries").click();
    await expect(page.getByRole('button', { name: /^Remove set logged at \d{1,2}:\d{2}/ })).toHaveCount(1);
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('lochia strip: each day is announced with its date and what she logged', async ({ page, consoleErrors }) => {
    // The coloured squares only had a hover title: a screen reader heard nothing.
    const api = await mockAccount(page, 'postpartum', {
      tables: {
        babies: [baby('baby-1', 'Lou', 10, 9)], birth_records: [],
        daily_health_signals: [{ id: 'sig-1', user_id: 'e2e-user-1', signal_date: resolveTokens('{{day:-9}}'), notes: 'Lochia: light-red', created_at: daysAgo(9) }],
      },
    });
    await page.goto('/dashboard/stage');
    await expect(page.getByRole('heading', { name: 'Lochia progression' })).toBeVisible();
    // Born 10 days ago, logged 9 days ago: the birth day is day 0 since
    // d2af87dd (lib/lochiaPattern.ts), so the log is day 1.
    await expect(page.getByRole('img', { name: /^Day 1 \(.+\): Light red$/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Day 0 \(.+\): no log$/ })).toBeVisible();
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('320 px phone: the after-birth page fits without sideways scrolling', async ({ page, consoleErrors }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const api = await mockAccount(page, 'postpartum', { tables: { babies: [baby('baby-1', 'Lou', 20, 19)], birth_records: [] } });
    await page.goto('/dashboard/stage');
    await expect(page.getByTestId('recovery-checkin')).toBeVisible();
    await page.getByRole('button', { name: 'Edit birth date' }).click();
    await expect(page.getByLabel("Baby's birth date")).toBeVisible();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('group', { name: /laugh and see the funny side/ })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: testInfo.outputPath('postpartum-stage-320.png'), fullPage: true });
    expect(api.unhandled).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
