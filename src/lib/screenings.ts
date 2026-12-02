// Browser entry point: the single source lives in api/_lib/screenings.ts so
// the "Preventive screening" card, Home's Today list and the calendar feed
// (api/_lib/calendar-feed.ts) use the same due dates.
export * from '../../api/_lib/screenings';
