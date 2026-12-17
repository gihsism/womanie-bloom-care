import { describe, it, expect } from 'vitest';
import { bookingPayload } from './doctor-notify';

// 2099-01-06 is a Tuesday. At 08:30 UTC, Zurich is 09:30 (UTC+1 in January).
// Tests verify that the notification shows Zurich time, not UTC.
const SLOT = new Date('2099-01-06T08:30:00Z');
const ID = 'appt-abc-123';

describe('bookingPayload', () => {
  it('booked: "New booking: {time}" in Zurich time', () => {
    const p = bookingPayload('booked', SLOT, ID);
    expect(p.body).toBe('New booking: Tue 6 Jan, 09:30');
  });

  it('moved: "A visit was moved to {time}" in Zurich time', () => {
    const p = bookingPayload('moved', SLOT, ID);
    expect(p.body).toBe('A visit was moved to Tue 6 Jan, 09:30');
  });

  it('cancelled: "A patient cancelled the visit on {time}" in Zurich time', () => {
    const p = bookingPayload('cancelled', SLOT, ID);
    expect(p.body).toBe('A patient cancelled the visit on Tue 6 Jan, 09:30');
  });

  it('shows Zurich time (09:30 CET), not UTC (08:30)', () => {
    for (const ev of ['booked', 'moved', 'cancelled'] as const) {
      const { body } = bookingPayload(ev, SLOT, ID);
      expect(body).toContain('09:30');
      expect(body).not.toContain('08:30');
    }
  });

  it('title is always "Womanie" — no patient name on the lock screen', () => {
    for (const ev of ['booked', 'moved', 'cancelled'] as const) {
      expect(bookingPayload(ev, SLOT, ID).title).toBe('Womanie');
    }
  });

  it('URL always points to the doctor dashboard', () => {
    for (const ev of ['booked', 'moved', 'cancelled'] as const) {
      expect(bookingPayload(ev, SLOT, ID).url).toBe('/doctor/dashboard');
    }
  });

  it('tag is "booking-{appointmentId}-{event}" for notification deduplication', () => {
    expect(bookingPayload('booked', SLOT, 'appt-99').tag).toBe('booking-appt-99-booked');
    expect(bookingPayload('moved', SLOT, 'appt-99').tag).toBe('booking-appt-99-moved');
    expect(bookingPayload('cancelled', SLOT, 'appt-99').tag).toBe('booking-appt-99-cancelled');
  });
});
