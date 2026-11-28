import type { Page } from '@playwright/test';
import { test, expect, mockAccount, accountFor } from './fixtures';

// Records -> Results with real-world lab reports: Swiss/German decimal
// commas, one test reported in two units over time, and the same report
// uploaded twice. Fixed dates (no tokens): only the Records page is used.

const lab = (id: string, o: Record<string, unknown>) => ({
  id, user_id: 'e2e-user-1', document_id: 'doc-1', data_type: 'lab_result', status: 'normal',
  reference_range: null, created_at: '2026-03-02T10:00:00Z', ...o,
});

const ROWS = [
  // Swiss report: decimal commas in the value and the range.
  lab('k-1', { document_id: 'doc-ch', title: 'Kalium', value: '2,9', unit: 'mmol/l', reference_range: '3,5–5,0', status: 'abnormal', date_recorded: '2026-03-01' }),
  // Glucose: mg/dL first, then mmol/L (written two ways).
  lab('g-1', { document_id: 'doc-a', title: 'Glucose', value: '90', unit: 'mg/dL', date_recorded: '2025-09-01' }),
  lab('g-2', { document_id: 'doc-b', title: 'Glucose', value: '5,1', unit: 'mmol/L', date_recorded: '2025-12-01' }),
  lab('g-3', { document_id: 'doc-c', title: 'Glucose', value: '5,4', unit: 'mmol/l', date_recorded: '2026-02-01' }),
  // The same report uploaded twice.
  lab('b-1', { document_id: 'doc-d', title: 'Vitamin B12', value: '350', unit: 'pmol/L', date_recorded: '2026-01-15' }),
  lab('b-2', { document_id: 'doc-e', title: 'Vitamin B12', value: '350', unit: 'pmol/L', date_recorded: '2026-01-15' }),
];

async function openResults(page: Page) {
  const { tables } = accountFor('menopause');
  await mockAccount(page, 'menopause', {
    tables: { current_extracted_data: [...tables.current_extracted_data, ...ROWS] },
  });
  await page.goto('/dashboard/medical-history');
  await expect(page.getByText('Talk to your doctor about')).toBeVisible();
}

test('decimal commas: the range bar reads "2,9" against "3,5–5,0"', async ({ page, consoleErrors }) => {
  await openResults(page);
  // 2.9 against the lower limit 3.5 is 17% below. The old reader saw
  // "2,9" as 2 and the range as "5-5", so no bar was drawn at all.
  const card = page.locator('div.rounded-xl', { hasText: 'Kalium' }).first();
  await expect(card.getByText('17% below')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('a test reported in two units charts only the latest unit; a re-uploaded report is not a trend', async ({ page, consoleErrors }) => {
  await openResults(page);
  await page.getByRole('button', { name: /Other Tests/ }).click();
  // The two mmol/L readings offer a 2-point trend; the old mg/dL row none.
  const glucose = page.locator('div.rounded', { hasText: 'Glucose' });
  await expect(glucose).toHaveCount(3);
  await expect(glucose.getByRole('button', { name: /^Trend \(2\)/ })).toHaveCount(2);
  await expect(glucose.filter({ hasText: 'mg/dL' }).getByRole('button', { name: /Trend/ })).toHaveCount(0);
  // The re-uploaded report: listed once, no trend.
  const b12 = page.locator('div.rounded', { hasText: 'Vitamin B12' });
  await expect(b12).toHaveCount(1);
  await expect(b12.getByRole('button', { name: /Trend/ })).toHaveCount(0);
  // Home-style "how results moved" card: no "350 from 350" for the re-upload,
  // and Glucose compared within mmol/L.
  await expect(page.getByRole('button', { name: /^Vitamin B12 .*from/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Glucose 5,4 mmol\/lfrom 5,1 mmol\/l/ })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('panel page: the sparkline and "your usual range" use only the latest unit', async ({ page, consoleErrors }) => {
  const panel = { panel: 'Blood sugar' };
  const g = (id: string, value: string, unit: string, date: string) =>
    lab(id, { document_id: `doc-${id}`, title: 'Glucose', value, unit, date_recorded: date, raw_data: panel });
  const { tables } = accountFor('menopause');
  await mockAccount(page, 'menopause', {
    tables: { current_extracted_data: [...tables.current_extracted_data,
      g('p1', '95', 'mg/dL', '2025-06-01'), g('p2', '5,0', 'mmol/L', '2025-09-01'), g('p3', '5,2', 'mmol/L', '2025-12-01'), g('p4', '5,4', 'mmol/l', '2026-02-01')] },
  });
  await page.goto('/dashboard/panel/blood-sugar');
  // Three mmol/L readings, not four with a mg/dL value 18 times larger.
  await expect(page.getByText('3 readings', { exact: true })).toBeVisible();
  await expect(page.getByText('4 readings', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/5\.0–5\.4/)).toBeVisible(); // was "5.0–95.0"
  await expect(page.getByText(/95\.0/)).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});

test.describe('320 px phone', () => {
  test.use({ viewport: { width: 320, height: 700 } });
  test('Results with a trend open: no sideways scroll; the trend toggle says what it opens', async ({ page }) => {
    await openResults(page);
    const panel = page.getByRole('button', { name: /Other Tests/ });
    await expect(panel).toHaveAttribute('aria-expanded', 'false');
    await panel.click();
    await expect(panel).toHaveAttribute('aria-expanded', 'true');
    // Screen readers hear which test each toggle belongs to.
    await expect(page.getByRole('button', { name: 'Trend (2) for Glucose' })).toHaveCount(2);
    const toggle = page.getByRole('button', { name: /Trend \(2\)/ }).first();
    await toggle.click();
    await expect(page.getByRole('button', { name: /Hide trend/ }).first()).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/readings •/).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('west of UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });
  test('a result dated 1 March shows 1 March, not 28 February', async ({ page }) => {
    await openResults(page);
    const card = page.locator('div.rounded-xl', { hasText: 'Kalium' }).first();
    await expect(card.getByText('📅 1 Mar 2026')).toBeVisible();
  });
  test('panel page readings list the day on the report', async ({ page }) => {
    const { tables } = accountFor('menopause');
    await mockAccount(page, 'menopause', { tables: { current_extracted_data: [...tables.current_extracted_data,
      lab('w1', { title: 'Glucose', value: '5,0', unit: 'mmol/L', date_recorded: '2026-02-01', raw_data: { panel: 'Blood sugar' } })] } });
    await page.goto('/dashboard/panel/blood-sugar');
    await expect(page.getByText('1 Feb 2026')).toBeVisible();
    await expect(page.getByText('31 Jan 2026')).toHaveCount(0);
  });
  test('the printable health record dates the flagged result 2026-03-01', async ({ page }) => {
    const { tables } = accountFor('menopause');
    await mockAccount(page, 'menopause', { tables: { current_extracted_data: [...tables.current_extracted_data, ...ROWS] } });
    await page.goto('/dashboard/health-record/print');
    const kalium = page.getByRole('row', { name: /Kalium/ }).first();
    await expect(kalium).toContainText('2026-03-01');
    await expect(kalium).not.toContainText('2026-02-28');
  });
});
