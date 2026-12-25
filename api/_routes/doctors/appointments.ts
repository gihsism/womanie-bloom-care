import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from '../../_lib/auth.js';
import { withSentry } from '../../_lib/sentry.js';
import { pickRows } from '../../_lib/row-shape.js';
import { PATIENT_CANCEL_PREFIX, patientCancelReason } from '../../_lib/patient-cancel-note.js';

// The doctor's own appointments for her dashboard (Your day, Needs you,
// Appointments tab), with exactly the fields those screens show.
//
//   GET /api/doctors/appointments
//
// Before, the dashboard read these rows through the generic /api/db
// (select('*'), column-limited since 2026-12-24). /api/db stays for old
// app versions; the current dashboard reads here.
//
// Scope: rows where doctor_id is the SESSION doctor (never a client
// value), and only while she still holds the doctor role (a revoked
// doctor keeps her rows but sees none). Patient names are NOT here: the
// dashboard takes them from /api/doctors/connections.
//
// notes: the screens read notes only on a cancelled visit, for the
// cancel reason. So notes leave the server only for cancelled rows, and
// only the reason part: the doctor's own "Cancelled by doctor: ..." note,
// or "Cancelled by patient: <reason>" without any older note in front of
// it. Any other note stays on the server.

// The exact keys of each appointment row (asserted by appointments.test.ts).
export const APPOINTMENT_KEYS = [
  'id', 'patient_id', 'scheduled_at', 'duration', 'consultation_type', 'status', 'notes',
] as const;

/** Same cap /api/db applied to an unlimited read. */
const MAX_ROWS = 5000;

const DOCTOR_CANCEL = /^Cancelled by doctor:/i;

/** What the doctor's screens may see of appointments.notes. */
export function doctorVisibleNotes(status: unknown, notes: unknown): string | null {
  if (status !== 'cancelled' || typeof notes !== 'string' || !notes) return null;
  if (DOCTOR_CANCEL.test(notes)) return notes;
  const reason = patientCancelReason(notes);
  return reason ? `${PATIENT_CANCEL_PREFIX}: ${reason}` : null;
}

async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const doctor = await getAuthUser(req);
  if (!doctor) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const rows = await sql.query(
      `SELECT a.id, a.patient_id, a.scheduled_at, a.duration, a.consultation_type, a.status, a.notes
         FROM appointments a
        WHERE a.doctor_id = $1
          -- A revoked doctor (role deleted, rows kept) sees no appointments.
          AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = a.doctor_id AND r.role = 'doctor')
        ORDER BY a.scheduled_at ASC
        LIMIT ${MAX_ROWS}`,
      [doctor.id]
    );
    const shaped = pickRows(rows, APPOINTMENT_KEYS).map(r => ({
      ...r,
      notes: doctorVisibleNotes(r.status, r.notes),
    }));
    return res.status(200).json({ appointments: shaped });
  } catch (error) {
    console.error('doctors/appointments error:', error);
    return res.status(500).json({ error: 'Failed to load appointments' });
  }
}

export default withSentry(handler);
