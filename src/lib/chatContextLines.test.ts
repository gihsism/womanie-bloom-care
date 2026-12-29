import { describe, it, expect } from 'vitest';
import { appointmentContextLine, doctorNoteContextLine } from './chatContextLines';

// What Ask AI is told about her visits and doctor notes: Swiss date style,
// 24-hour Swiss time, whatever the phone's language (QA 2026-12-24).
describe('Ask AI context lines', () => {
  it('a visit is written in Swiss time, 24-hour, day before month', () => {
    // 09:30 UTC in January = 10:30 in Zürich.
    const line = appointmentContextLine({ scheduled_at: '2027-01-06T09:30:00.000Z', doctor_title: 'Dr.', doctor_name: 'Muster', doctor_specialties: ['Gynaecology'], consultation_type: 'video' }, false);
    expect(line).toBe('6 Jan 2027 at 10:30 with Dr. Muster, Gynaecology (video)');
    expect(line).not.toMatch(/AM|PM|\d+\/\d+\//);
  });
  it('abroad it says Swiss time', () => {
    expect(appointmentContextLine({ scheduled_at: '2027-01-06T09:30:00.000Z', doctor_title: null, doctor_name: null, doctor_specialties: null, consultation_type: null }, true))
      .toBe('6 Jan 2027 at 10:30 (Swiss time) with a doctor (consultation)');
  });
  it('a doctor note carries the day as "3 Dec 2026"', () => {
    expect(doctorNoteContextLine({ created_at: '2026-12-03T12:00:00.000Z', doctor_title: 'Dr.', doctor_name: 'Muster', title: 'Follow-up', content: 'All fine', note_type: 'general' }))
      .toBe('3 Dec 2026 — Dr. Muster (general): Follow-up — All fine');
  });
});
