import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './sheet';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';

// Sheets and dialogs opened from code (no <Trigger>) give focus back to the
// button that opened them when they close (live 2026-12-02: Home's Log sheet
// left keyboard focus on <body>).
function SheetHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Log today</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom">
          <SheetTitle>Log today</SheetTitle>
          <SheetDescription>Log how you feel</SheetDescription>
          <button type="button">Save</button>
        </SheetContent>
      </Sheet>
    </>
  );
}

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Missed today</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>What to do</DialogTitle>
          <DialogDescription>Steps</DialogDescription>
          <button type="button">Done</button>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe('focus goes back to the opener', () => {
  it('controlled Sheet: Escape returns focus to the button', async () => {
    const user = userEvent.setup();
    render(<SheetHarness />);
    const opener = screen.getByRole('button', { name: 'Log today' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.activeElement).toBe(opener);
  });

  it('controlled Dialog: Escape returns focus to the button', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);
    const opener = screen.getByRole('button', { name: 'Missed today' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.activeElement).toBe(opener);
  });
});
