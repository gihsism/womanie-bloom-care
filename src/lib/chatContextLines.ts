import { formatVisitShort } from './booking';
import { formatDate } from './dateFormat';

// The "Upcoming appointments" and "Recent doctor notes" lines Ask AI sends
// with her question. They used the phone's own locale (toLocaleString), so
// on a phone set to US English the assistant read "1/6/2027, 10:00:00 AM"
// and answered with US dates and a 12-hour clock; a visit's time was also
// the phone's zone, not the Swiss time Visits shows. Same wording as the
// rest of the app: "6 Jan 2027 at 10:00" (Swiss time), "3 Dec 2026".

export interface ContextAppointment {
  scheduled_at: string;
  doctor_title: string | null;
  doctor_name: string | null;
  doctor_specialties: string[] | null;
  consultation_type: string | null;
}

export function appointmentContextLine(a: ContextAppointment, outside?: boolean): string {
  const doc = [a.doctor_title, a.doctor_name].filter(Boolean).join(' ') || 'a doctor';
  const spec = Array.isArray(a.doctor_specialties) && a.doctor_specialties.length > 0 ? `, ${a.doctor_specialties[0]}` : '';
  return `${formatVisitShort(new Date(a.scheduled_at), outside)} with ${doc}${spec} (${a.consultation_type || 'consultation'})`;
}

export interface ContextDoctorNote {
  created_at: string;
  doctor_title: string | null;
  doctor_name: string | null;
  title: string;
  content: string;
  note_type: string | null;
}

export function doctorNoteContextLine(n: ContextDoctorNote): string {
  const doc = [n.doctor_title, n.doctor_name].filter(Boolean).join(' ') || 'doctor';
  return `${formatDate(n.created_at)} — ${doc} (${n.note_type || 'note'}): ${n.title} — ${n.content.slice(0, 200)}`;
}
