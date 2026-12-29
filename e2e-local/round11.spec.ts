import type { Page } from '@playwright/test';
import { test, expect, mockAccount, accountFor } from './fixtures';

/** The page's layout width: on a phone it grows to fit an over-wide line. */
const pageWidth = (page: Page) => page.evaluate(() => Math.max(innerWidth, document.documentElement.scrollWidth));

// QA round 4 (2026-12-24): layout and landmarks found at 390 px.

test.beforeEach(({ browserName: _b }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-390', 'phone width only');
});

test('Upload dialog: a long German file name wraps; the Upload button stays on screen', async ({ page, consoleErrors }) => {
  const api = await mockAccount(page, 'menstrual-cycle');
  await page.goto('/dashboard/medical-history');
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Upload health document' });
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'Laborbefund_Blutuntersuchung_Schilddruesenfunktionsparameter_Universitaetsspital_2026.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
  });
  await expect(dialog.getByText(/^Laborbefund_Blut/)).toBeVisible();
  // Was 565 px wide inside a 390 px screen: title, fields and the Upload button cut off.
  const width = await dialog.evaluate((d) => ({ scroll: d.scrollWidth, client: d.clientWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.client);
  const upload = await dialog.getByRole('button', { name: 'Upload document' }).boundingBox();
  expect(upload!.x + upload!.width).toBeLessThanOrEqual(390);
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('Delete a document with a long unspaced file name: the confirm dialog fits the screen', async ({ page, consoleErrors }) => {
  const [doc] = accountFor('menstrual-cycle').tables.health_documents;
  // No AI name yet (analysis pending or failed): the dialog names the file.
  const api = await mockAccount(page, 'menstrual-cycle', { tables: { health_documents: [{
    ...doc, ai_suggested_name: null,
    file_name: 'Laborbefund_Blutuntersuchung_Schilddruesenfunktionsparameter_Universitaetsspital_2026.pdf',
  }] } });
  await page.goto('/dashboard/medical-history');
  await page.getByRole('tab', { name: 'Documents' }).click();
  await page.getByRole('tabpanel', { name: 'Documents' }).getByRole('button', { name: /Laborbefund_Blut/ }).click();
  // The Health Timeline names it too: it made the page 747 px wide (a phone
  // widens its layout to the widest line, so check the page's own width).
  await expect(page.getByRole('heading', { name: 'Health Timeline' })).toBeVisible();
  expect(await pageWidth(page)).toBe(390);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toBeVisible();
  // Was 428 px wider than the dialog: title and both buttons off screen.
  // (Polled: the dialog zooms in.)
  await expect.poll(() => confirm.evaluate((d) => Math.round(d.getBoundingClientRect().right))).toBeLessThanOrEqual(390);
  const width = await confirm.evaluate((d) => ({ scroll: d.scrollWidth, client: d.clientWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.client);
  await expect(confirm.getByRole('button', { name: 'Keep document' })).toBeInViewport();
  await confirm.getByRole('button', { name: 'Keep document' }).click();
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('Visits and the prep sheet: a question with a pasted link stays on a phone screen', async ({ page, consoleErrors }) => {
  const link = 'https://www.usz.ch/fachbereich/gynaekologie/angebote/schilddruesenunterfunktion-in-der-schwangerschaft-und-stillzeit';
  const api = await mockAccount(page, 'menstrual-cycle', { tables: { visit_questions: [
    { id: 'vq-1', user_id: 'e2e-user-1', appointment_id: 'apt-1', questions: [{ id: 'q-1', text: `Is this relevant for me? ${link}`, asked: false }] },
  ] } });
  await page.goto('/dashboard/appointments');
  await expect(page.getByText(link)).toBeVisible();
  expect(await pageWidth(page)).toBe(390);
  await page.goto('/dashboard/appointments/apt-1/prep');
  await expect(page.getByTestId('visit-prep-sheet').getByText(link)).toBeVisible();
  expect(await pageWidth(page)).toBe(390);
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('Help, Privacy, Connected devices, Compare and Find a doctor have one main landmark and a heading', async ({ page, consoleErrors }) => {
  const api = await mockAccount(page, 'menstrual-cycle', { json: { '/api/doctors/list': { doctors: [] } } });
  // Screen-reader users jump to "main"; these pages had none (axe: landmark-one-main).
  for (const path of ['/dashboard/help', '/dashboard/privacy', '/dashboard/devices', '/dashboard/compare', '/find-doctor']) {
    await page.goto(path);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
  }
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('Keyboard: after deleting a document, focus stays on the document list (was dropped to the page top)', async ({ page, consoleErrors }) => {
  const [doc] = accountFor('menstrual-cycle').tables.health_documents;
  const api = await mockAccount(page, 'menstrual-cycle', { tables: { health_documents: [
    doc, { ...doc, id: 'doc-2', ai_suggested_name: 'QA test document', uploaded_at: doc.uploaded_at },
  ] } });
  await page.context().route((u) => u.pathname === '/api/docs/delete', async (route) => {
    const { documentId } = route.request().postDataJSON() as { documentId: string };
    api.tables.health_documents = api.tables.health_documents.filter((d) => d.id !== documentId);
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.goto('/dashboard/medical-history');
  await page.getByRole('tab', { name: 'Documents' }).click();
  await page.getByRole('tabpanel', { name: 'Documents' }).getByRole('button', { name: 'QA test document' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).focus();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('alertdialog');
  await confirm.getByRole('button', { name: 'Delete document' }).focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'My Documents (1)' });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  expect(api.unhandled).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
