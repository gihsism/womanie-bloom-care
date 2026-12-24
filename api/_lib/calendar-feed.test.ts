import { describe, it, expect } from 'vitest';
import { addDays } from 'date-fns';
import {
  buildCalendarFeed, buildFeedEvents, parseCalendarPrefs, hashFeedToken, newFeedToken, userUidKey,
  DEFAULT_CALENDAR_PREFS, FEED_TOKEN_RE, type CalendarPrefs, type FeedInput,
} from './calendar-feed';
import { computeCyclePrediction } from './cycle-prediction';
import { foldIcsLine, escapeIcsText } from './ics';

// 2026-12-02 12:00 in Zurich (CET, UTC+1).
const NOW = new Date('2026-12-02T11:00:00Z');
const ALL_ON: CalendarPrefs = { visits: true, period: true, fertile: true, checkups: true, pill: true, details: false };

function input(over: Partial<FeedInput> = {}): FeedInput {
  return {
    userId: 'user_cal_1',
    prefs: DEFAULT_CALENDAR_PREFS,
    lifeStage: 'menstrual-cycle',
    now: NOW,
    origin: 'https://womanie.info',
    appointments: [{
      id: 'apt-1',
      scheduled_at: '2026-12-15T08:30:00Z',
      duration: 45,
      consultation_type: 'in_person',
      status: 'scheduled',
      doctor_name: 'Anna Muster',
      doctor_title: 'Dr.',
      practice_address: 'Bahnhofstrasse 1, 8001 Zürich; 2. Stock',
    }],
    periods: [
      { period_start_date: '2026-09-10', period_end_date: '2026-09-14', cycle_length: 28 },
      { period_start_date: '2026-10-08', period_end_date: '2026-10-12', cycle_length: 28 },
      { period_start_date: '2026-11-05', period_end_date: '2026-11-09', cycle_length: 28 },
    ],
    signals: [],
    appData: {},
    pregnancyDueDate: null,
    babies: [],
    ...over,
  };
}

/** Unfolds RFC 5545 lines and returns them. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n');
const props = (ics: string, name: string) => unfold(ics).filter(l => l.startsWith(`${name}:`) || l.startsWith(`${name};`));

describe('calendar feed: valid iCalendar', () => {
  const ics = buildCalendarFeed(input({ prefs: { ...ALL_ON, details: true } }));

  it('is one VCALENDAR with CRLF line ends, balanced blocks and the required properties', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/); // no bare CR or LF
    const lines = unfold(ics).filter(Boolean);
    for (const block of ['VCALENDAR', 'VEVENT', 'VTIMEZONE', 'DAYLIGHT', 'STANDARD', 'VALARM']) {
      expect(lines.filter(l => l === `BEGIN:${block}`).length, block).toBe(lines.filter(l => l === `END:${block}`).length);
    }
    expect(lines).toContain('VERSION:2.0');
    expect(lines.some(l => l.startsWith('PRODID:'))).toBe(true);
    // Every event has UID, DTSTAMP, DTSTART and DTEND.
    const events = ics.split('BEGIN:VEVENT').slice(1);
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      for (const p of ['UID:', 'DTSTAMP:', 'DTSTART', 'DTEND', 'SUMMARY:']) expect(e, p).toContain(p);
    }
  });

  it('folds every line at 75 octets', () => {
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('gives every event a unique UID under womanie.info', () => {
    const uids = props(ics, 'UID').map(l => l.slice(4));
    expect(new Set(uids).size).toBe(uids.length);
    for (const u of uids) expect(u).toMatch(/^[a-z0-9-]+@womanie\.info$/);
  });
});

describe('calendar feed: escaping', () => {
  it('escapes commas, semicolons, backslashes and newlines in text', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const ics = buildCalendarFeed(input());
    expect(props(ics, 'LOCATION')).toEqual(['LOCATION:Bahnhofstrasse 1\\, 8001 Zürich\\; 2. Stock']);
  });

  it('folds without splitting a multi-byte character', () => {
    const line = `DESCRIPTION:${'ü'.repeat(100)}`;
    const folded = foldIcsLine(line);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded).not.toContain('�');
  });

  it('a doctor name with special characters stays one SUMMARY', () => {
    const ics = buildCalendarFeed(input({
      prefs: { ...DEFAULT_CALENDAR_PREFS, details: true },
      appointments: [{ ...input().appointments[0], doctor_name: 'Müller, Eva; MD\nX' }],
    }));
    expect(props(ics, 'SUMMARY')).toContain('SUMMARY:Visit with Dr. Müller\\, Eva\\; MD\\nX');
  });
});

describe('calendar feed: time zones', () => {
  it('declares Europe/Zurich and writes visits in Zurich wall time (winter, CET)', () => {
    const ics = buildCalendarFeed(input());
    expect(ics).toContain('X-WR-TIMEZONE:Europe/Zurich');
    expect(ics).toContain('TZID:Europe/Zurich');
    expect(ics).toContain('DTSTART;TZID=Europe/Zurich:20261215T093000');
    expect(ics).toContain('DTEND;TZID=Europe/Zurich:20261215T101500');
  });

  it('summer time (CEST, UTC+2)', () => {
    const ics = buildCalendarFeed(input({ now: new Date('2027-06-01T10:00:00Z'), appointments: [{ ...input().appointments[0], scheduled_at: '2027-07-01T07:30:00Z' }] }));
    expect(ics).toContain('DTSTART;TZID=Europe/Zurich:20270701T093000');
  });

  it('a visit across the spring change keeps its real length', () => {
    // 2027-03-28 01:30 CET, 60 min -> 03:30 CEST (02:00-03:00 does not exist).
    const ics = buildCalendarFeed(input({ now: new Date('2027-03-20T10:00:00Z'), appointments: [{ ...input().appointments[0], scheduled_at: '2027-03-28T00:30:00Z', duration: 60 }] }));
    expect(ics).toContain('DTSTART;TZID=Europe/Zurich:20270328T013000');
    expect(ics).toContain('DTEND;TZID=Europe/Zurich:20270328T033000');
  });

  it('reminders are all-day dates (VALUE=DATE), DTEND the day after', () => {
    const ics = buildCalendarFeed(input({ prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false } }));
    const starts = props(ics.slice(ics.indexOf('END:VTIMEZONE')), 'DTSTART');
    expect(starts.length).toBe(3);
    for (const s of starts) expect(s).toMatch(/^DTSTART;VALUE=DATE:\d{8}$/);
  });

  it('reads "today" in Zurich, not in UTC (23:30 UTC on 1 Dec is already 2 Dec)', () => {
    const late = new Date('2026-12-01T23:30:00Z');
    const pills = buildFeedEvents(input({
      now: late, lifeStage: 'contraception', prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, pill: true },
      appData: { 'contraception:packStartDate': '2026-11-04' },
    }));
    // 2 Dec is day 29 = day 1 of the second pack.
    expect(pills[0].summary).toBe('Womanie: reminder');
    expect(pills.map(e => e.uid)).toContain(`${userUidKey('user_cal_1')}-pill-pack-20261202`);
  });
});

describe('calendar feed: what goes in (her switches)', () => {
  const kinds = (prefs: CalendarPrefs, over: Partial<FeedInput> = {}) => [...new Set(buildFeedEvents(input({ prefs, ...over })).map(e => e.kind))].sort();

  it('defaults: visits and period on, the rest off', () => {
    expect(DEFAULT_CALENDAR_PREFS).toEqual({ visits: true, period: true, fertile: false, checkups: false, pill: false, details: false });
    expect(kinds(DEFAULT_CALENDAR_PREFS)).toEqual(['period', 'visit']);
  });

  it('each switch adds or removes only its own events', () => {
    const none = { visits: false, period: false, fertile: false, checkups: false, pill: false, details: false };
    expect(kinds(none)).toEqual([]);
    expect(kinds({ ...none, visits: true })).toEqual(['visit']);
    expect(kinds({ ...none, period: true })).toEqual(['period']);
    expect(kinds({ ...none, fertile: true })).toEqual(['fertile']);
  });

  it('period and fertile window only in the cycle and trying-to-conceive stages, and only with a logged period', () => {
    expect(kinds(ALL_ON, { lifeStage: 'conception' })).toEqual(['fertile', 'period', 'visit']);
    for (const stage of ['pregnancy', 'postpartum', 'menopause', 'contraception', 'ivf']) {
      expect(kinds({ ...ALL_ON, checkups: false, pill: false }, { lifeStage: stage }), stage).toEqual(['visit']);
    }
    expect(kinds(ALL_ON, { periods: [] })).toEqual(['visit']);
  });

  it('cancelled visits and visits older than 90 days are left out', () => {
    const base = input().appointments[0];
    const ev = buildFeedEvents(input({ appointments: [
      { ...base, id: 'a', status: 'cancelled' },
      { ...base, id: 'b', scheduled_at: '2026-08-01T08:00:00Z' },
      { ...base, id: 'c', scheduled_at: '2026-11-20T08:00:00Z' },
    ] })).filter(e => e.kind === 'visit');
    expect(ev.map(e => e.uid)).toEqual(['visit-c']);
  });

  it('parses stored switches; unknown keys and non-booleans fall back to the defaults', () => {
    expect(parseCalendarPrefs(null)).toEqual(DEFAULT_CALENDAR_PREFS);
    expect(parseCalendarPrefs('{"fertile":true,"visits":"yes","x":true}')).toEqual({ ...DEFAULT_CALENDAR_PREFS, fertile: true });
  });
});

describe('calendar feed: privacy of the wording', () => {
  const babies = [{ id: 'b1', name: 'Lina', birth_date: '2026-10-20', lastVaccineAt: null }];

  it('discreet by default: every title is "Womanie: appointment" or "Womanie: reminder"', () => {
    for (const stage of ['menstrual-cycle', 'pregnancy', 'postpartum', 'menopause', 'contraception']) {
      const ics = buildCalendarFeed(input({
        prefs: ALL_ON, lifeStage: stage, babies, pregnancyDueDate: '2027-05-01',
        appData: { screenings: { mammogram: { lastDone: '2025-02-01' } }, 'contraception:packStartDate': '2026-11-20' },
      }));
      for (const s of props(ics, 'SUMMARY')) expect(s, stage).toMatch(/^SUMMARY:Womanie: (appointment|reminder)$/);
      expect(ics, stage).not.toContain('Muster');
      expect(ics, stage).not.toContain('Lina');
    }
  });

  it('"Show details" names the event, the doctor and the baby', () => {
    const ics = buildCalendarFeed(input({ prefs: { ...ALL_ON, details: true } }));
    expect(ics).toContain('SUMMARY:Visit with Dr. Anna Muster');
    expect(ics).toContain('SUMMARY:Period expected');
    expect(ics).toContain('SUMMARY:Fertile window');
    const pp = buildCalendarFeed(input({ prefs: { ...ALL_ON, details: true }, lifeStage: 'postpartum', babies }));
    expect(pp).toContain('Lina: vaccinations around 2 months');
  });

  it('never carries lab values, diagnoses, visit notes or a specialty (the inputs do not even take them)', () => {
    const ics = buildCalendarFeed(input({
      prefs: { ...ALL_ON, details: true },
      appointments: [{ ...input().appointments[0], notes: 'PCOS, AMH 0.4 ng/mL', specialties: ['Fertility'] } as never],
      signals: [{ signal_date: '2026-11-20', notes: 'LH test: positive; BBT: 36.4°C', discharge: 'ewcm' }],
    }));
    for (const s of ['PCOS', 'AMH', 'ng/mL', 'Fertility', 'LH test', 'BBT', '36.4']) expect(ics).not.toContain(s);
  });

  it('every event is CLASS:PRIVATE; reminders do not block her time, visits do', () => {
    const ics = buildCalendarFeed(input({ prefs: ALL_ON }));
    const events = ics.split('BEGIN:VEVENT').slice(1);
    for (const e of events) {
      expect(e).toContain('CLASS:PRIVATE');
      expect(e).toContain(e.includes('TZID=') ? 'TRANSP:OPAQUE' : 'TRANSP:TRANSPARENT');
    }
  });
});

describe('calendar feed: dates come from the app\'s own rules', () => {
  const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

  it('the next period and fertile window are exactly the cycle prediction Home runs', () => {
    const inp = input({ prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, fertile: true } });
    const p = computeCyclePrediction({
      periodRecords: inp.periods.map(r => ({ period_start_date: String(r.period_start_date), period_end_date: r.period_end_date as string, cycle_length: 28 })),
      daySignals: {},
    }, new Date(2026, 11, 2, 12, 0));
    const ev = buildFeedEvents(inp);
    const period = ev.filter(e => e.kind === 'period');
    const fertile = ev.filter(e => e.kind === 'fertile');
    expect(period).toHaveLength(3);
    expect(ymd(period[0].allDay!.start)).toBe(ymd(p.predictedPeriodStart));
    expect(ymd(period[0].allDay!.end)).toBe(ymd(addDays(p.predictedPeriodEnd, 1)));
    expect(ymd(period[1].allDay!.start)).toBe(ymd(addDays(p.predictedPeriodStart, p.averageCycleLength)));
    expect(ymd(fertile[0].allDay!.start)).toBe(ymd(p.fertileWindowStart));
    expect(ymd(fertile[0].allDay!.end)).toBe(ymd(addDays(p.fertileWindowEnd, 1)));
    // Last period 5 Nov, 28-day cycles: next one 3 Dec, as Home says.
    expect(ymd(period[0].allDay!.start)).toBe('20261203');
  });

  it('UIDs stay the same when the feed is fetched again later in the same cycle', () => {
    const a = buildFeedEvents(input({ prefs: ALL_ON })).map(e => e.uid);
    const b = buildFeedEvents(input({ prefs: ALL_ON, now: new Date('2026-12-02T20:00:00Z') })).map(e => e.uid);
    expect(b).toEqual(a);
  });

  it('pill: a new pack every 28 days, pill-free days from day 22; no break for a mini-pill', () => {
    const base = { lifeStage: 'contraception', prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, pill: true }, appData: { 'contraception:packStartDate': '2026-11-20', 'contraception:method': 'pill' } };
    const ev = buildFeedEvents(input(base));
    const packs = ev.filter(e => e.uid.includes('pill-pack')).map(e => ymd(e.allDay!.start));
    const breaks = ev.filter(e => e.uid.includes('pill-break')).map(e => [ymd(e.allDay!.start), ymd(e.allDay!.end)]);
    expect(packs).toEqual(['20261120', '20261218', '20270115', '20270212']);
    expect(breaks[0]).toEqual(['20261211', '20261218']);
    const mini = buildFeedEvents(input({ ...base, appData: { ...base.appData, 'contraception:pillType': 'pop-desogestrel' } }));
    expect(mini.filter(e => e.uid.includes('pill-break'))).toEqual([]);
    // Combined 24/4 (2026-12-21): pill-free days from day 25, 4 days.
    const p244 = buildFeedEvents(input({ ...base, appData: { ...base.appData, 'contraception:pillType': 'combined-24-4' } }));
    const b244 = p244.filter(e => e.uid.includes('pill-break'));
    expect([ymd(b244[0].allDay!.start), ymd(b244[0].allDay!.end)]).toEqual(['20261214', '20261218']);
    expect(b244[0].description).toMatch(/^Pack day 25: the 4 pill-free/);
    expect(ev.find(e => e.uid.includes('pill-break'))!.description).toMatch(/^Pack day 22: the 7 pill-free/);
    // A ring user gets no pill events.
    expect(buildFeedEvents(input({ ...base, appData: { ...base.appData, 'contraception:method': 'ring' } }))).toEqual([]);
  });

  it('screenings: due again from the date she logged (menopause), not-routine tests left out', () => {
    const ev = buildFeedEvents(input({
      lifeStage: 'menopause', prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, checkups: true },
      appData: { screenings: JSON.stringify({ mammogram: { lastDone: '2025-01-10' }, thyroid: { lastDone: '2022-01-01' } }) },
    }));
    expect(ev.map(e => [e.uid.split('-').slice(1).join('-'), ymd(e.allDay!.start)])).toEqual([['screening-mammogram-20270110', '20270110']]);
  });

  it('pregnancy: Tdap and (for a winter due date) RSV windows, unless marked received', () => {
    const base = { lifeStage: 'pregnancy', pregnancyDueDate: '2027-02-10', prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, checkups: true } };
    // Due 10 Feb 2027 -> week 0 starts 6 May 2026; week 32 starts 16 Dec 2026. Tdap (week 13) opened in Aug.
    const ev = buildFeedEvents(input(base));
    expect(ev.map(e => [e.uid.split('-')[2], ymd(e.allDay!.start)])).toEqual([['tdap', '20260805'], ['rsv', '20261216']]);
    const marked = buildFeedEvents(input({ ...base, appData: { preg_vaccinations: { tdap: { receivedDate: '2026-09-01' } } } }));
    expect(marked.map(e => e.uid.split('-')[2])).toEqual(['rsv']);
  });

  it('baby: the vaccination ages still ahead, skipped once a vaccination is logged around them', () => {
    const base = { lifeStage: 'postpartum', prefs: { ...DEFAULT_CALENDAR_PREFS, visits: false, checkups: true } };
    const ev = buildFeedEvents(input({ ...base, babies: [{ id: 'b1', name: 'Lina', birth_date: '2026-10-20' }] }));
    expect(ev.map(e => ymd(e.allDay!.start))).toEqual(['20261220', '20270220', '20270720', '20271020']);
    const logged = buildFeedEvents(input({ ...base, babies: [{ id: 'b1', name: 'Lina', birth_date: '2026-10-20', lastVaccineAt: '2026-12-18T09:00:00Z' }] }));
    expect(logged.map(e => ymd(e.allDay!.start))).toEqual(['20270220', '20270720', '20271020']);
  });
});

describe('feed link secret', () => {
  it('is 43 random url-safe characters; only its SHA-256 is stored', () => {
    const t = newFeedToken();
    expect(t).toMatch(FEED_TOKEN_RE);
    expect(t).toHaveLength(43);
    expect(newFeedToken()).not.toBe(t);
    expect(hashFeedToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashFeedToken(t)).not.toContain(t);
  });
});

describe('calendar feed: no predictions once the period is more than 14 days late (QA 2026-12-24)', () => {
  const periods = [
    { period_start_date: '2026-10-01', period_end_date: '2026-10-05', cycle_length: 28 },
    { period_start_date: '2026-10-29', period_end_date: '2026-11-02', cycle_length: 28 },
  ];
  const prefs = { ...ALL_ON, visits: false, checkups: false, pill: false };
  const kindsAt = (iso: string) => buildFeedEvents(input({ prefs, periods, now: new Date(iso) })).map(e => e.kind).sort();

  it('28 days late (24 Dec, Home: "No period logged for 56 days"): no period, no fertile window', () => {
    expect(kindsAt('2026-12-24T19:00:00Z')).toEqual([]);
  });

  it('14 days late: still predicted (as Home), and on time too', () => {
    expect(kindsAt('2026-12-10T11:00:00Z')).toContain('period');
    expect(kindsAt('2026-11-20T11:00:00Z')).toEqual(['fertile', 'fertile', 'fertile', 'period', 'period', 'period']);
  });

  it('15 days late: none', () => {
    expect(kindsAt('2026-12-11T11:00:00Z')).toEqual([]);
  });
});
