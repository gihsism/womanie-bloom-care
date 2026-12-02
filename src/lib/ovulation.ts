// Browser entry point: the single source lives in api/_lib/ovulation.ts so
// Home's cycle prediction and the calendar feed (api/_lib/calendar-feed.ts)
// use the same rule.
export * from '../../api/_lib/ovulation';
