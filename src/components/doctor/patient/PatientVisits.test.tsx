import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PatientVisits from './PatientVisits';

const apt = (id: string, scheduled_at: string, status: string | null = 'scheduled') =>
  ({ id, scheduled_at, status, consultation_type: 'in_person', notes: null });

describe('PatientVisits (doctor): questions under the visit they belong to', () => {
  it('shows each visit\'s saved questions read-only, under that visit only', () => {
    render(
      <PatientVisits
        appointments={[apt('a1', '2099-12-10T09:00:00Z'), apt('a2', '2099-12-01T09:00:00Z')]}
        visitQuestions={[
          { appointment_id: 'a1', scheduled_at: '2099-12-10T09:00:00Z', updated_at: null, questions: [
            { id: 'x', text: 'Is my iron low?', asked: false },
            { id: 'y', text: 'Can I travel?', asked: true },
          ] },
        ]}
      />,
    );
    expect(screen.getByText("Questions she's bringing (2) · written by the patient")).toBeInTheDocument();
    expect(screen.getByText('Is my iron low?')).toBeInTheDocument();
    expect(screen.getByText('Can I travel?').className).toMatch(/line-through/);
    expect(screen.getAllByLabelText("Questions she's bringing to this visit")).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('no questions block for a cancelled visit or when none were saved', () => {
    render(
      <PatientVisits
        appointments={[apt('a1', '2099-12-10T09:00:00Z', 'cancelled'), apt('a2', '2099-12-01T09:00:00Z')]}
        visitQuestions={[
          { appointment_id: 'a1', scheduled_at: '2099-12-10T09:00:00Z', updated_at: null, questions: [{ id: 'x', text: 'Hidden?', asked: false }] },
          { appointment_id: 'a2', scheduled_at: '2099-12-01T09:00:00Z', updated_at: null, questions: '[]' },
        ]}
      />,
    );
    expect(screen.queryByText('Hidden?')).toBeNull();
    expect(screen.queryByLabelText("Questions she's bringing to this visit")).toBeNull();
  });
});

describe('PatientVisits (doctor): her cancel reason', () => {
  const withNotes = (id: string, status: string, notes: string | null) =>
    ({ id, scheduled_at: '2099-12-10T09:00:00Z', status, consultation_type: 'in_person', notes });

  it('reads "Cancelled by the patient: ..." like the Appointments list, not the raw stored note', () => {
    render(<PatientVisits appointments={[withNotes('a1', 'cancelled', 'Cancelled by patient: I am travelling')]} />);
    expect(screen.getByText('Cancelled by the patient: I am travelling')).toBeInTheDocument();
    expect(screen.queryByText('Cancelled by patient: I am travelling')).toBeNull();
  });

  it('keeps an older note above her reason', () => {
    render(<PatientVisits appointments={[withNotes('a1', 'cancelled', 'Bring last labs\n\nCancelled by patient: Sick child')]} />);
    expect(screen.getByText('Bring last labs')).toBeInTheDocument();
    expect(screen.getByText('Cancelled by the patient: Sick child')).toBeInTheDocument();
  });

  it('a doctor-cancelled visit and an ordinary note are shown as before', () => {
    render(
      <PatientVisits
        appointments={[withNotes('a1', 'cancelled', 'Cancelled by doctor: Clinic closed'), withNotes('a2', 'completed', 'Follow up in 3 months')]}
      />,
    );
    expect(screen.getByText('Cancelled by doctor: Clinic closed')).toBeInTheDocument();
    expect(screen.getByText('Follow up in 3 months')).toBeInTheDocument();
    expect(screen.queryByText(/Cancelled by the patient/)).toBeNull();
  });
});
