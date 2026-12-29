import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axeViolations } from '@/test/axe';

// A11Y 2026-12-25, doctor dashboard on a phone: the visit close-out buttons
// ("It happened", "Patient didn't come", "Undo") and the note Edit / Delete
// were 28 px targets; the note's "Edit" did not say which note.

vi.mock('@/integrations/db/client', () => ({ db: { from: () => ({}) } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

import AppointmentsView from './DoctorAppointments';
import PatientNotes from './patient/PatientNotes';

const past = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const patients = [{ id: 'c1', patient_id: 'p1', status: 'approved', created_at: '2026-01-01T00:00:00Z', connection_type: 'code', patient_full_name: 'Anna' }];

describe('doctor visit close-out on a phone', () => {
  it('"It happened", "Patient didn\'t come" and "Undo" keep their names and get the 44 px touch area', async () => {
    const apts = [
      { id: 'a1', patient_id: 'p1', scheduled_at: past(3), status: 'scheduled', consultation_type: 'video', duration: 30 },
      { id: 'a2', patient_id: 'p1', scheduled_at: past(30), status: 'completed', consultation_type: 'video', duration: 30 },
    ];
    const { container } = render(<MemoryRouter><AppointmentsView appointments={apts} patients={patients} onChange={vi.fn()} /></MemoryRouter>);
    for (const name of [/^It happened: the visit with Anna/, /^Patient didn't come: Anna/, /^Undo: reopen the visit with Anna/]) {
      expect(screen.getByRole('button', { name })).toHaveClass('tap-target');
    }
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('doctor notes', () => {
  it('Edit says which note; Edit and Delete get the 44 px touch area', async () => {
    const note = { id: 'n1', title: 'Iron follow-up', content: 'Recheck ferritin in 3 months.', note_type: 'observation', created_at: '2026-12-01T10:00:00Z', is_visible_to_patient: true };
    const { container } = render(
      <PatientNotes doctorId="d1" patientId="p1" notes={[note]} formOpen={false}
        draft={{ title: '', content: '', note_type: 'observation', is_visible_to_patient: true }}
        onDraftChange={vi.fn()} onFormOpenChange={vi.fn()} onChanged={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Edit note: Iron follow-up' })).toHaveClass('tap-target');
    expect(screen.getByRole('button', { name: 'Delete note: Iron follow-up' })).toHaveClass('tap-target');
    expect(await axeViolations(container)).toEqual([]);
  });
});
