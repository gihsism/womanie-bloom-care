import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { gestationalDay, gestationalWeek } from './pregnancyVaccines';
import { pregnancyWeek } from './doctorPatient';
import PregnancyBodyMap from '@/components/dashboard/PregnancyBodyMap';

// QA 2026-12-21 review follow-up: every place that turns a due date into a
// pregnancy week counts calendar days (ACOG reVITALize:
// GA = 280 - (EDD - date)), not milliseconds. Zurich, due 15 Jan 2027 (CET):
// LMP 10 Apr 2026 (CEST), so exactly one DST change lies in between and the
// ms versions turned the week over at 01:00 on 17 Apr instead of midnight.
const tz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; vi.useRealTimers(); });

const due = new Date(2027, 0, 15);
const at0030 = new Date(2026, 3, 17, 0, 30);

describe('Home pregnancy hero (PregnancyBodyMap)', () => {
  it('shows week 1 at 00:30 on 17 Apr, not week 0', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at0030);
    render(<MemoryRouter><PregnancyBodyMap dueDate={due} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Week 1 of 40$/);
    vi.useRealTimers();
  });
});

describe('gestationalWeek / gestationalDay (vaccine windows, check-ups card, phone reminders)', () => {
  it('day 7 = week 1 at 00:30 on 17 Apr', () => {
    expect(gestationalDay(due, at0030)).toBe(7);
    expect(gestationalWeek(due, at0030)).toBe(1);
    expect(gestationalDay(due, new Date(2026, 3, 16, 23, 59))).toBe(6);
  });
  it('LMP in CET, now in CEST: day 84 = week 12 at 00:30 (the ms count said day 83, week 11)', () => {
    const dueOct = new Date(2026, 9, 20); // LMP 13 Jan 2026
    const now = new Date(2026, 3, 7, 0, 30); // 84 days after the LMP, after the March change
    expect(gestationalDay(dueOct, now)).toBe(84);
    expect(gestationalWeek(dueOct, now)).toBe(12);
  });
  it('still null outside 0-320 days', () => {
    expect(gestationalDay(due, new Date(2026, 3, 9, 12))).toBeNull();
    expect(gestationalWeek(null, at0030)).toBeNull();
  });
});

describe('doctor brief pregnancyWeek', () => {
  it('a stored YYYY-MM-DD due date counts her calendar days, not UTC midnight rounded', () => {
    // 14 Jan 2027 at 13:30 Zurich is 1 day before the due date: 39+6.
    const now = new Date(2027, 0, 14, 13, 30).getTime();
    expect(pregnancyWeek('2027-01-15', now)).toEqual({ week: 39, daysToDue: 1 });
    // The old Math.round((UTC midnight - now) / 24 h) gave 0 days -> week 40 from about 13:00.
    expect(pregnancyWeek('2027-01-15', new Date(2027, 0, 14, 9).getTime())).toEqual({ week: 39, daysToDue: 1 });
  });
  it('the week turns at midnight across DST', () => {
    expect(pregnancyWeek('2027-01-15', at0030.getTime())?.week).toBe(1);
  });
});
