// Minimal .ics (iCalendar) builder for a single event. Compatible with
// Apple Calendar, Google Calendar, Outlook, and most other consumers.
// We intentionally produce a one-event VCALENDAR rather than a feed —
// the user downloads a file per appointment. The subscribable feed of
// all her visits and reminders is api/_lib/calendar-feed.ts.
// Escaping, line folding and date formats are shared with it (api/_lib/ics.ts).

import { escapeIcsText, foldIcsLine, formatIcsUtc as formatUtc } from '../../api/_lib/ics';

export interface IcsEvent {
  uid: string;
  start: Date;
  durationMinutes: number;
  title: string;
  description?: string;
  location?: string;
  url?: string;
}

export function buildIcs(event: IcsEvent): string {
  const end = new Date(event.start.getTime() + event.durationMinutes * 60_000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Womanie//Appointment//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}@womanie.info`,
    `DTSTAMP:${formatUtc(new Date())}`,
    `DTSTART:${formatUtc(event.start)}`,
    `DTEND:${formatUtc(end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  if (event.url) lines.push(`URL:${escapeIcsText(event.url)}`);
  // Reminder 15 minutes before, the default that matches what most
  // calendars set for a new event with no explicit alarm.
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT15M',
    `DESCRIPTION:${escapeIcsText(event.title)}`,
    'END:VALARM'
  );
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n');
}

export function downloadIcs(event: IcsEvent, filename?: string) {
  const content = buildIcs(event);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename ?? `appointment-${event.uid}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
