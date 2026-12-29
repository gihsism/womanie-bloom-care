// The optional reason a patient gives when she cancels a visit.
//
// It is kept in appointments.notes, after anything already there (no
// booking flow writes notes today, but older rows may have one, and it is
// never overwritten): "<old note>\n\nCancelled by patient: <reason>".
// Her Undo removes exactly that tail again, so a visit back on the
// schedule carries no reason. Used by the patient's cancel dialog
// (src/pages/dashboard/Appointments.tsx), the doctor's Appointments list
// and the server check (appointment-update.ts).

export const PATIENT_CANCEL_PREFIX = 'Cancelled by patient';
export const MAX_PATIENT_CANCEL_REASON = 300;

const TAIL = /(?:\n\n)?Cancelled by patient:\s*([\s\S]*)$/i;

/** The notes to save when she cancels with `reason`; null when there is no reason (notes stay as they are). */
export function withPatientCancelReason(notes: string | null | undefined, reason: string): string | null {
  const r = reason.trim().slice(0, MAX_PATIENT_CANCEL_REASON);
  if (!r) return null;
  const old = (notes ?? '').trim();
  return old ? `${old}\n\n${PATIENT_CANCEL_PREFIX}: ${r}` : `${PATIENT_CANCEL_PREFIX}: ${r}`;
}

/** The reason she gave when she cancelled, else null. */
export function patientCancelReason(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const m = notes.match(TAIL);
  return m ? m[1].trim() || null : null;
}

/** The notes without her cancel reason (what they were before she cancelled); null when nothing is left. */
export function withoutPatientCancelReason(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const rest = notes.replace(TAIL, '').trim();
  return rest || null;
}

const DOCTOR_CANCEL = /^Cancelled by doctor:/i;

/** What the doctor's screens may see of appointments.notes. */
export function doctorVisibleNotes(status: unknown, notes: unknown): string | null {
  if (typeof status !== 'string' || status.toLowerCase() !== 'cancelled' || typeof notes !== 'string' || !notes) return null;
  if (DOCTOR_CANCEL.test(notes)) return notes;
  const reason = patientCancelReason(notes);
  return reason ? `${PATIENT_CANCEL_PREFIX}: ${reason}` : null;
}
