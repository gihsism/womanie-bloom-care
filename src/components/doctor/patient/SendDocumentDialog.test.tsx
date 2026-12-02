import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

const sendDocumentToPatient = vi.fn();
vi.mock('@/lib/documentFiles', () => ({
  documentFileProblem: () => null,
  sendDocumentToPatient: (...a: unknown[]) => sendDocumentToPatient(...a),
}));

import SendDocumentDialog from './SendDocumentDialog';

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen(true)}>reopen</button>
      <SendDocumentDialog patientId="p1" patientName="Anna" open={open} onOpenChange={setOpen} onSent={() => {}} />
    </>
  );
}

describe('SendDocumentDialog (doctor)', () => {
  it('Cancel forgets the picked file: on reopen Send stays off until a file is picked again', () => {
    render(<Harness />);
    const file = new File(['%PDF'], 'lab.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('File'), { target: { files: [file] } });
    expect(screen.getByRole('button', { name: 'Send to patient' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'reopen', hidden: true }));

    expect(screen.getByRole('button', { name: 'Send to patient' })).toBeDisabled();
    expect(sendDocumentToPatient).not.toHaveBeenCalled();
  });
});
