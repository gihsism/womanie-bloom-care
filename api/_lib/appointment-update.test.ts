import { describe, it, expect, vi } from 'vitest';
import { checkAppointmentUpdate } from './appointment-update';

const NOW = new Date('2026-11-24T12:00:00Z');
const FUTURE = '2026-12-01T10:00:00Z';
const PAST = '2026-11-20T10:00:00Z';
const PATIENT = 'pat_1';
const DOCTOR = 'doc_1';

function row(over: Partial<Record<string, unknown>> = {}) {
  return { patient_id: PATIENT, doctor_id: DOCTOR, status: 'scheduled', scheduled_at: FUTURE, duration: 30, notes: null, ...over };
}

// isDoctor: whether the caller still holds the 'doctor' role (approved).
function q(aptRow: unknown | null, clash = false, isDoctor = true) {
  return vi.fn(async (text: string) => {
    if (/FROM appointments WHERE id = \$1/.test(text)) return aptRow ? [aptRow] : [];
    if (/SELECT 1 FROM appointments a/.test(text)) return clash ? [{ '?column?': 1 }] : [];
    if (/FROM user_roles/.test(text)) return isDoctor ? [{ '?column?': 1 }] : [];
    return [];
  });
}

const byId = [['id', 'eq', 'apt_1']] as Array<[string, string, unknown]>;

describe('checkAppointmentUpdate', () => {
  it('requires an id filter', async () => {
    const r = await checkAppointmentUpdate(q(row()), PATIENT, [], { status: 'cancelled' }, NOW);
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it('404s when the caller is neither party', async () => {
    const r = await checkAppointmentUpdate(q(null), 'stranger', byId, { status: 'cancelled' }, NOW);
    expect(r).toMatchObject({ ok: false, status: 404 });
  });

  describe('patient', () => {
    it('may cancel her own upcoming visit (Appointments.tsx)', async () => {
      expect(await checkAppointmentUpdate(q(row()), PATIENT, byId, { status: 'cancelled' }, NOW)).toEqual({ ok: true });
    });

    it('may add a note with the cancellation', async () => {
      expect(await checkAppointmentUpdate(q(row()), PATIENT, byId, { status: 'cancelled', notes: 'Sick' }, NOW)).toEqual({ ok: true });
    });

    it('may not write a note that poses as the doctor', async () => {
      const r = await checkAppointmentUpdate(q(row()), PATIENT, byId, { status: 'cancelled', notes: 'Cancelled by doctor: x' }, NOW);
      expect(r.ok).toBe(false);
    });

    it('may not edit notes without cancelling', async () => {
      const r = await checkAppointmentUpdate(q(row()), PATIENT, byId, { notes: 'hi' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 403 });
    });

    it('may not cancel a past visit', async () => {
      const r = await checkAppointmentUpdate(q(row({ scheduled_at: PAST })), PATIENT, byId, { status: 'cancelled' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 403 });
    });

    it('may not mark a visit completed or no-show', async () => {
      for (const status of ['completed', 'no_show', 'confirmed']) {
        const r = await checkAppointmentUpdate(q(row()), PATIENT, byId, { status }, NOW);
        expect(r).toMatchObject({ ok: false, status: 403 });
      }
    });

    it('may undo her own cancellation (the Undo toast)', async () => {
      const r = await checkAppointmentUpdate(q(row({ status: 'cancelled' })), PATIENT, byId, { status: 'scheduled' }, NOW);
      expect(r).toEqual({ ok: true });
    });

    it("may not un-cancel the doctor's cancellation", async () => {
      const r = await checkAppointmentUpdate(
        q(row({ status: 'cancelled', notes: 'Cancelled by doctor: away' })), PATIENT, byId, { status: 'scheduled' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 403 });
    });

    it('may not reopen a completed visit', async () => {
      const r = await checkAppointmentUpdate(q(row({ status: 'completed' })), PATIENT, byId, { status: 'scheduled' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 403 });
    });

    it('may not restore a cancelled visit whose slot was taken since', async () => {
      const r = await checkAppointmentUpdate(q(row({ status: 'cancelled' }), true), PATIENT, byId, { status: 'scheduled' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 409 });
    });

    it('may give a reason when cancelling, kept after an older note', async () => {
      const notes = 'Booked for my smear\n\nCancelled by patient: I have a fever';
      expect(await checkAppointmentUpdate(q(row({ notes: 'Booked for my smear' })), PATIENT, byId, { status: 'cancelled', notes }, NOW)).toEqual({ ok: true });
    });

    it('may not give a reason longer than the dialog allows', async () => {
      const r = await checkAppointmentUpdate(q(row()), PATIENT, byId, { status: 'cancelled', notes: `Cancelled by patient: ${'x'.repeat(301)}` }, NOW);
      expect(r).toMatchObject({ ok: false, status: 400 });
    });

    it('Undo may take her reason off again, and nothing else', async () => {
      const cancelled = row({ status: 'cancelled', notes: 'Old note\n\nCancelled by patient: fever' });
      expect(await checkAppointmentUpdate(q(cancelled), PATIENT, byId, { status: 'scheduled', notes: 'Old note' }, NOW)).toEqual({ ok: true });
      const bare = row({ status: 'cancelled', notes: 'Cancelled by patient: fever' });
      expect(await checkAppointmentUpdate(q(bare), PATIENT, byId, { status: 'scheduled', notes: null }, NOW)).toEqual({ ok: true });
      const r = await checkAppointmentUpdate(q(cancelled), PATIENT, byId, { status: 'scheduled', notes: 'Something new' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 403 });
    });

    it('cannot cancel twice', async () => {
      const r = await checkAppointmentUpdate(q(row({ status: 'cancelled' })), PATIENT, byId, { status: 'cancelled' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 409 });
    });
  });

  describe('doctor (DoctorAppointments.tsx)', () => {
    it('a revoked, rejected or pending doctor (no doctor role) changes nothing', async () => {
      for (const [data, at, status] of [
        [{ status: 'cancelled', notes: 'Cancelled by doctor: ill' }, FUTURE, 'scheduled'],
        [{ status: 'completed' }, PAST, 'scheduled'],
        [{ status: 'no_show' }, PAST, 'scheduled'],
        [{ status: 'scheduled' }, PAST, 'completed'],
      ] as const) {
        const r = await checkAppointmentUpdate(q(row({ scheduled_at: at, status }), false, false), DOCTOR, byId, data, NOW);
        expect(r).toMatchObject({ ok: false, status: 403 });
      }
    });

    it('the patient side does not depend on any role', async () => {
      const r = await checkAppointmentUpdate(q(row(), false, false), PATIENT, byId, { status: 'cancelled' }, NOW);
      expect(r).toEqual({ ok: true });
    });

    it('keeps cancel-with-reason on an upcoming visit', async () => {
      const r = await checkAppointmentUpdate(q(row()), DOCTOR, byId, { status: 'cancelled', notes: 'Cancelled by doctor: ill' }, NOW);
      expect(r).toEqual({ ok: true });
    });

    it('keeps complete and no-show on a visit that has happened', async () => {
      for (const status of ['completed', 'no_show']) {
        expect(await checkAppointmentUpdate(q(row({ scheduled_at: PAST })), DOCTOR, byId, { status }, NOW)).toEqual({ ok: true });
      }
    });

    it('keeps Undo of a close-out', async () => {
      for (const current of ['completed', 'no_show']) {
        const r = await checkAppointmentUpdate(q(row({ scheduled_at: PAST, status: current })), DOCTOR, byId, { status: 'scheduled' }, NOW);
        expect(r).toEqual({ ok: true });
      }
    });

    it('needs a reason to cancel (the patient sees it)', async () => {
      for (const data of [
        { status: 'cancelled' },
        { status: 'cancelled', notes: '' },
        { status: 'cancelled', notes: 'Cancelled by doctor:   ' },
        { status: 'cancelled', notes: 'ill' },
        { status: 'cancelled', notes: `Cancelled by doctor: ${'x'.repeat(700)}` },
      ]) {
        const r = await checkAppointmentUpdate(q(row()), DOCTOR, byId, data, NOW);
        expect(r).toMatchObject({ ok: false, status: 400 });
      }
    });

    it('may not cancel a past or already closed visit', async () => {
      const past = await checkAppointmentUpdate(q(row({ scheduled_at: PAST })), DOCTOR, byId, { status: 'cancelled', notes: 'Cancelled by doctor: x' }, NOW);
      expect(past).toMatchObject({ ok: false, status: 403 });
      const again = await checkAppointmentUpdate(q(row({ status: 'cancelled' })), DOCTOR, byId, { status: 'cancelled', notes: 'Cancelled by doctor: x' }, NOW);
      expect(again).toMatchObject({ ok: false, status: 409 });
    });

    it("may not reopen a cancelled visit (hers or the patient's)", async () => {
      for (const notes of [null, 'Cancelled by doctor: away', 'Sick']) {
        const r = await checkAppointmentUpdate(q(row({ status: 'cancelled', notes })), DOCTOR, byId, { status: 'scheduled' }, NOW);
        expect(r).toMatchObject({ ok: false, status: 403 });
      }
    });

    it('may not close out a visit that has not happened yet, or a cancelled one', async () => {
      for (const status of ['completed', 'no_show']) {
        const future = await checkAppointmentUpdate(q(row()), DOCTOR, byId, { status }, NOW);
        expect(future).toMatchObject({ ok: false, status: 403 });
        const cancelled = await checkAppointmentUpdate(q(row({ scheduled_at: PAST, status: 'cancelled' })), DOCTOR, byId, { status }, NOW);
        expect(cancelled).toMatchObject({ ok: false, status: 409 });
      }
    });

    it("may not overwrite the patient's booking note", async () => {
      for (const data of [{ notes: 'edited' }, { status: 'completed', notes: 'x' }]) {
        const r = await checkAppointmentUpdate(q(row({ scheduled_at: PAST })), DOCTOR, byId, data, NOW);
        expect(r).toMatchObject({ ok: false, status: 403 });
      }
    });

    it('rejects an unknown status', async () => {
      const r = await checkAppointmentUpdate(q(row()), DOCTOR, byId, { status: 'paid' }, NOW);
      expect(r).toMatchObject({ ok: false, status: 400 });
    });
  });
});
