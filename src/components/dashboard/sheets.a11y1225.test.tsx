import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { axeViolations } from '@/test/axe';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/db/client', () => ({ db: { from: () => ({}) } }));
vi.mock('@/lib/documentFiles', () => ({ uploadDocumentBlob: vi.fn() }));

import DailyLogSheet from './calendar/DailyLogSheet';
import DocumentUpload from './DocumentUpload';

// A11Y 2026-12-25: the period log sheet and the document upload dialog with a
// keyboard: Tab stays inside, Escape closes, focus goes back to the button
// that opened it; small icon buttons get the 44 px touch area; the upload's
// "Uploading..." (on a disabled button, not read out) is announced.

const signal = { date: '2026-12-11', symptoms: [], intercourse: [{ protected: true, id: 'i1' }], mood: [], discharge: null, notes: '' };

function LogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Log this day</button>
      <DailyLogSheet open={open} onOpenChange={setOpen} date={new Date(2026, 11, 11)} signal={signal as never} onUpdateSignal={vi.fn()} />
    </>
  );
}

describe('period log sheet with a keyboard', () => {
  it('Tab stays inside, Escape closes, focus returns to the opener', async () => {
    const user = userEvent.setup();
    render(<LogHarness />);
    const opener = screen.getByRole('button', { name: 'Log this day' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog');
    for (let i = 0; i < 40; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('"Remove this entry" has a name and the 44 px touch area; the open sheet passes axe', async () => {
    const user = userEvent.setup();
    render(<LogHarness />);
    await user.click(screen.getByRole('button', { name: 'Log this day' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Remove this entry' })).toHaveClass('tap-target');
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe('document upload dialog', () => {
  it('Escape closes it and focus returns to the "Upload health document" card', async () => {
    const user = userEvent.setup();
    render(<DocumentUpload />);
    const opener = screen.getByRole('button', { name: /Upload health document/ });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('removing the chosen file puts focus back on the file field; the status line is ready for "Uploading..."', async () => {
    const user = userEvent.setup();
    render(<DocumentUpload open onOpenChange={vi.fn()} showTrigger={false} />);
    const field = screen.getByLabelText('Select file');
    await user.upload(field, new File(['x'], 'labs.pdf', { type: 'application/pdf' }));
    const remove = screen.getByRole('button', { name: 'Remove selected file' });
    expect(remove).toHaveClass('tap-target');
    await user.click(remove);
    expect(document.activeElement).toBe(field);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('status').some(s => s.className.includes('sr-only'))).toBe(true);
  });
});

// Screens too heavy to render here: the fixes are checked in the source.
const src = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');

describe('labs and records (source checks)', () => {
  it('lab panel: "Refresh" button\'s name contains its visible word; loading and errors are announced', () => {
    const s = src('src/pages/dashboard/PanelDetail.tsx');
    expect(s).toContain('aria-label="Refresh AI insight"');
    expect(s).not.toContain('Regenerate AI insight');
    expect(s).toMatch(/<div aria-live="polite">\s*\{aiLoading && !aiSummary/);
    expect(s).toMatch(/<p role="alert" className="text-xs text-destructive">\s*Could not generate summary/);
  });

  it('Records "Read this first": the 🚨 / ⚠️ sign is hidden and its status is said in words', () => {
    const s = src('src/pages/MedicalHistory.tsx');
    expect(s).toMatch(/aria-hidden="true">\s*\{f\.status === 'critical' \? '🚨' : '⚠️'\}/);
    expect(s).toContain(`<span className="sr-only">{f.status === 'critical' ? 'Critical: ' : 'Abnormal: '}</span>`);
    expect(s).toContain('id="records-upload" size="sm" className="tap-target');
  });
});

describe('other small fixes (source checks)', () => {
  it('pregnancy "Edit" says what it edits and gets the touch area', () => {
    expect(src('src/components/dashboard/PregnancyTracker.tsx')).toMatch(/className="tap-target h-8 gap-1\.5"\s*aria-label="Edit due date"/);
  });
  it('after-birth recovery table: the trend column header is not empty', () => {
    expect(src('src/components/dashboard/PostpartumRecoveryCheckin.tsx')).toContain('<th className="pl-2"><span className="sr-only">Change</span></th>');
  });
  it('doctor Today list: "Hide this cancellation" gets the touch area', () => {
    expect(src('src/components/doctor/DoctorTodayList.tsx')).toContain('className="tap-target h-8 w-8 p-0 mr-2 text-muted-foreground"');
  });
});
