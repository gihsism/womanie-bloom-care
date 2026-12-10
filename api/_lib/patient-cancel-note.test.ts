import { describe, it, expect } from 'vitest';
import { patientCancelReason, withPatientCancelReason, withoutPatientCancelReason } from './patient-cancel-note';

describe('patient cancel note', () => {
  it('adds her reason after an older note and reads it back', () => {
    const n = withPatientCancelReason('Booked for my smear', '  I have a fever ');
    expect(n).toBe('Booked for my smear\n\nCancelled by patient: I have a fever');
    expect(patientCancelReason(n)).toBe('I have a fever');
    expect(withoutPatientCancelReason(n)).toBe('Booked for my smear');
  });

  it('with no older note the reason is the whole note; Undo leaves nothing', () => {
    const n = withPatientCancelReason(null, 'Away that week');
    expect(n).toBe('Cancelled by patient: Away that week');
    expect(withoutPatientCancelReason(n)).toBeNull();
  });

  it('an empty reason changes nothing', () => {
    expect(withPatientCancelReason('Old', '   ')).toBeNull();
  });

  it('caps the reason at 300 characters', () => {
    expect(patientCancelReason(withPatientCancelReason(null, 'x'.repeat(400)))).toHaveLength(300);
  });

  it("finds no reason in a doctor's cancellation or an ordinary note", () => {
    expect(patientCancelReason('Cancelled by doctor: ill')).toBeNull();
    expect(patientCancelReason('Booked for my smear')).toBeNull();
    expect(patientCancelReason(null)).toBeNull();
  });
});
