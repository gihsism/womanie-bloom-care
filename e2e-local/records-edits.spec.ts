import type { Page } from '@playwright/test';
import { test, expect, mockAccount } from './fixtures';

// QA round 7 (2026-12-25): renaming a document. The server refused every
// rename (the generic update set updated_at, a column health_documents
// does not have), yet the screen said "Renamed" because the db facade
// returns { error } instead of throwing. Now a refused rename says so.

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'phone-390', 'once'); });

async function rename(page: Page, to: string) {
  await page.goto('/dashboard/medical-history');
  await page.getByRole('tab', { name: 'Documents' }).click();
  await page.getByRole('tabpanel', { name: 'Documents' }).getByRole('button', { name: /Blood test - iron and vitamin D/ }).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Rename document' });
  await dialog.getByLabel('Document name').fill(to);
  await dialog.getByRole('button', { name: 'Rename' }).click();
}

test('renaming a document saves the new name', async ({ page, consoleErrors }) => {
  const api = await mockAccount(page, 'menstrual-cycle');
  await rename(page, 'Iron check March');
  await expect(page.getByText('Renamed', { exact: true }).first()).toBeVisible();
  expect(api.tables.health_documents[0].ai_suggested_name).toBe('Iron check March');
  await expect(page.getByText('Iron check March').first()).toBeVisible();
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

for (const [what, refused] of [
  ['a refused rename', { status: 400, contentType: 'application/json', body: '{"error":"Invalid request."}' }],
  ['a rename that matched no document', { status: 200, contentType: 'application/json', body: '{"rows":[],"rowCount":0}' }],
] as const) test(`${what} says it failed, not "Renamed"`, async ({ page }) => {
  const api = await mockAccount(page, 'menstrual-cycle');
  await page.context().route((u) => u.pathname === '/api/db', async (route) => {
    const b = route.request().postDataJSON() as { table?: string; operation?: string };
    if (b.table === 'health_documents' && b.operation === 'update') {
      return route.fulfill(refused);
    }
    return route.fallback();
  });
  await rename(page, 'Iron check March');
  await expect(page.getByText('Failed to rename.').first()).toBeVisible();
  await expect(page.getByText('Renamed', { exact: true })).toHaveCount(0);
  expect(api.tables.health_documents[0].ai_suggested_name).toBe('Blood test - iron and vitamin D');
  expect(api.unhandled).toEqual([]);
});
