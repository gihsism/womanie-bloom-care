import { describe, it, expect } from 'vitest';
import { dueTriggerPush } from '../../src/lib/ivfJourney';
import {
  planUserReminders, triggerPushDue, localParts, isQuietHours, inDayWindow, parsePrefs, userTimeZone, wallClock, appDataValue, underTwo,
  type SubscriptionRow, type UserData,
} from './push-schedule';

const sub = (over: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id: 'sA', user_id: 'A', endpoint: 'https://push.example/A', p256dh: 'k', auth: 'a',
  timezone: 'Europe/Zurich', prefs: { medicine: true, period: true, appointment: true }, ...over,
});

const data = (over: Partial<UserData> = {}): UserData => ({
  userId: 'A', lifeStage: 'menstrual-cycle', meds: [], doses: [], period: null, appointments: [], ...over,
});

const MED = { id: 'm1', user_id: 'A', reminder_times: ['08:00', '20:00'] };

describe('local time', () => {
  it('reads the clock in her timezone', () => {
    // 07:05 UTC in November = 08:05 in Zurich (UTC+1), 02:05 in New York.
    expect(localParts(new Date('2026-11-26T07:05:00Z'), 'Europe/Zurich')).toEqual({ date: '2026-11-26', minutes: 8 * 60 + 5 });
    expect(localParts(new Date('2026-11-26T07:05:00Z'), 'America/New_York')).toEqual({ date: '2026-11-26', minutes: 2 * 60 + 5 });
    // Summer time: 06:05 UTC in July = 08:05 in Zurich (UTC+2).
    expect(localParts(new Date('2026-07-01T06:05:00Z'), 'Europe/Zurich').minutes).toBe(8 * 60 + 5);
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(localParts(new Date('2026-11-26T07:05:00Z'), 'Not/AZone').minutes).toBe(7 * 60 + 5);
  });

  it('quiet hours are 22:00-07:00', () => {
    expect(isQuietHours(21 * 60 + 59)).toBe(false);
    expect(isQuietHours(22 * 60)).toBe(true);
    expect(isQuietHours(3 * 60)).toBe(true);
    expect(isQuietHours(6 * 60 + 59)).toBe(true);
    expect(isQuietHours(7 * 60)).toBe(false);
    expect(inDayWindow(8 * 60)).toBe(false); // Womanie-timed reminders wait for 09:00
    expect(inDayWindow(9 * 60)).toBe(true);
  });

  it('uses the most recently updated device timezone', () => {
    expect(userTimeZone([
      sub({ timezone: 'America/New_York', updated_at: '2026-01-01' }),
      sub({ timezone: 'Europe/Zurich', updated_at: '2026-11-01' }),
    ])).toBe('Europe/Zurich');
  });
});

describe('medicine reminders', () => {
  it('fires at her local reminder time, not UTC', () => {
    const at = new Date('2026-11-26T07:05:00Z'); // 08:05 Zurich
    const zurich = planUserReminders(data({ meds: [MED] }), [sub()], at);
    expect(zurich.map(r => r.key)).toEqual(['med:m1:2026-11-26:08:00']);
    expect(zurich[0].payload.body).toContain('08:00');
    const ny = planUserReminders(data({ meds: [MED] }), [sub({ timezone: 'America/New_York' })], at);
    expect(ny).toEqual([]); // 02:05 in New York: nothing due yet
  });

  it('a medicine taken only on some cycle days reminds only on those days; an unknown cycle reminds', () => {
    const at = new Date('2026-11-26T07:05:00Z'); // 08:05 in Zurich, 26 Nov
    const period = { ...MED, cycle_day_from: 1, cycle_day_to: 5 };
    // Last start 24 Nov: today is cycle day 3.
    expect(planUserReminders(data({ meds: [period], period: { period_start_date: '2026-11-24', cycle_length: 28 } }), [sub()], at)).toHaveLength(1);
    // Last start 10 Nov: today is cycle day 17, not one of its days.
    expect(planUserReminders(data({ meds: [period], period: { period_start_date: '2026-11-10', cycle_length: 28 } }), [sub()], at)).toEqual([]);
    expect(planUserReminders(data({ meds: [period], period: null }), [sub()], at)).toHaveLength(1);
  });

  it('skips a time already covered by a logged dose today', () => {
    const at = new Date('2026-11-26T07:05:00Z');
    const doses = [{ user_id: 'A', medication_id: 'm1', occurred_at: '2026-11-26T06:50:00Z' }];
    expect(planUserReminders(data({ meds: [MED], doses }), [sub()], at)).toEqual([]);
    // A dose from yesterday (local) does not count.
    const old = [{ user_id: 'A', medication_id: 'm1', occurred_at: '2026-11-25T19:00:00Z' }];
    expect(planUserReminders(data({ meds: [MED], doses: old }), [sub()], at)).toHaveLength(1);
  });

  it('sends up to 2 hours late with the same neutral text, and not later', () => {
    const body = (iso: string) => planUserReminders(data({ meds: [MED] }), [sub()], new Date(iso)).map(r => r.payload.body);
    for (const iso of ['2026-11-26T07:05:00Z', '2026-11-26T08:45:00Z']) expect(body(iso)).toEqual(['Reminder for your 08:00 medicine. Check your log before taking it.']);
    expect(body('2026-11-26T09:00:00Z')).toHaveLength(1); // 10:00
    expect(body('2026-11-26T09:01:00Z')).toEqual([]);
  });

  it('stays quiet about a dose she took, even with an earlier one skipped', () => {
    const med = { id: 'm1', user_id: 'A', reminder_times: ['08:00', '10:00'] };
    const at = (iso: string, dose: string) => planUserReminders(
      data({ meds: [med], doses: [{ user_id: 'A', medication_id: 'm1', occurred_at: dose }] }), [sub()], new Date(iso)).map(r => r.key);
    for (const now of ['2026-11-26T09:05:00Z', '2026-11-26T09:45:00Z', '2026-11-26T10:45:00Z']) {
      expect(at(now, '2026-11-26T09:02:00Z')).toEqual([]); // 10:02, just after the time
      expect(at(now, '2026-11-26T08:58:00Z')).toEqual([]); // 09:58, just before it
    }
    // The 08:00 dose taken at 08:05 does not silence 10:00.
    expect(at('2026-11-26T09:05:00Z', '2026-11-26T07:05:00Z')).toEqual(['med:m1:2026-11-26:10:00']);
  });

  it('a late dose does not silence the next one', () => {
    const at = (times: string[], now: string, ...doses: string[]) => planUserReminders(
      data({ meds: [{ id: 'm1', user_id: 'A', reminder_times: times }], doses: doses.map(d => ({ user_id: 'A', medication_id: 'm1', occurred_at: `2026-11-26T${d}:00Z` })) }),
      [sub()], new Date(`2026-11-26T${now}:00Z`)).map(r => r.key.slice(-5)); // UTC; Zurich is an hour ahead
    expect(at(['08:00', '20:00'], '19:20', '13:05')).toEqual(['20:00']);
    expect(at(['08:00', '14:00', '20:00'], '13:20', '10:05')).toEqual(['14:00']);
    expect(at(['08:00', '10:00'], '09:20', '08:05')).toEqual(['10:00']);
    // Both logged early in the day: enough for today.
    expect(at(['08:00', '20:00'], '19:20', '07:00', '08:00')).toEqual([]);
  });

  it('a dose logged just after midnight belongs to the evening before', () => {
    const at = (times: string[], now: string, ...doses: string[]) => planUserReminders(
      data({ meds: [{ id: 'm1', user_id: 'A', reminder_times: times }], doses: doses.map(d => ({ user_id: 'A', medication_id: 'm1', occurred_at: d })) }),
      [sub()], new Date(now)).map(r => r.key);
    const late = '2026-11-25T23:12:00Z'; // 00:12 on the 26th
    expect(at(['23:30'], '2026-11-26T22:40:00Z', late)).toEqual(['med:m1:2026-11-26:23:30']);
    expect(at(['23:30'], '2026-11-25T23:20:00Z', late)).toEqual([]); // not again for the 25th
    expect(at(['08:00', '23:30'], '2026-11-26T07:10:00Z', '2026-11-25T07:05:00Z', late)).toEqual(['med:m1:2026-11-26:08:00']);
    // Yesterday's dose was already logged: this one is today's.
    expect(at(['23:30'], '2026-11-26T22:40:00Z', '2026-11-25T22:35:00Z', late)).toEqual([]);
  });

  it('a medicine added after midnight is not reminded for the evening before', () => {
    const med = { id: 'm2', user_id: 'A', reminder_times: ['23:30'] };
    const at = (created_at: string) => planUserReminders(data({ meds: [{ ...med, created_at }] }), [sub()], new Date('2026-11-26T23:15:00Z')).map(r => r.key);
    expect(at('2026-11-26T23:10:00Z')).toEqual([]);
    expect(at('2026-11-20T10:00:00Z')).toEqual(['med:m2:2026-11-26:23:30']);
  });

  it('a time just before midnight still goes out just after it, once, for its own day', () => {
    const med = { id: 'm2', user_id: 'A', reminder_times: ['23:30'] };
    const at = (iso: string, over: Partial<UserData> = {}) => planUserReminders(data({ meds: [med], ...over }), [sub()], new Date(iso)).map(r => r.key);
    expect(at('2026-11-26T22:40:00Z')).toEqual(['med:m2:2026-11-26:23:30']); // 23:40
    expect(at('2026-11-26T23:10:00Z')).toEqual(['med:m2:2026-11-26:23:30']); // 00:10, same key
    expect(at('2026-11-27T00:31:00Z')).toEqual([]); // 01:31
    expect(at('2026-11-26T23:10:00Z', { doses: [{ user_id: 'A', medication_id: 'm2', occurred_at: '2026-11-26T23:05:00Z' }] })).toEqual([]); // logged 00:05
    // Yesterday's cycle day decides: day 5 is hers, today (day 6) is not.
    const cyc = { meds: [{ ...med, cycle_day_from: 1, cycle_day_to: 5 }], period: { period_start_date: '2026-11-22', cycle_length: 28 } };
    expect(at('2026-11-26T23:10:00Z', cyc)).toEqual(['med:m2:2026-11-26:23:30']);
  });

  it('is not held for a phone that is off beyond its window', () => {
    const ttl = (iso: string) => planUserReminders(data({ meds: [MED] }), [sub()], new Date(iso))[0].ttlSeconds;
    expect(ttl('2026-11-26T07:10:00Z')).toBe(110 * 60);
    expect(ttl('2026-11-26T09:00:00Z')).toBe(5 * 60);
  });

  it('honours a time she set herself inside quiet hours', () => {
    const med = { id: 'm2', user_id: 'A', reminder_times: ['23:00'] };
    const at = new Date('2026-11-26T22:05:00Z'); // 23:05 Zurich
    expect(planUserReminders(data({ meds: [med] }), [sub()], at).map(r => r.type)).toEqual(['medicine']);
  });

  it('reads Postgres array text and ignores junk times', () => {
    const med = { id: 'm3', user_id: 'A', reminder_times: '{08:00,"25:00",bad}' };
    const at = new Date('2026-11-26T07:05:00Z');
    expect(planUserReminders(data({ meds: [med] }), [sub()], at).map(r => r.key)).toEqual(['med:m3:2026-11-26:08:00']);
  });

  it('never names the medicine on the lock screen', () => {
    const med = { id: 'm4', user_id: 'A', reminder_times: ['08:00'], name: 'Sertraline' };
    const r = planUserReminders(data({ meds: [med] }), [sub()], new Date('2026-11-26T07:05:00Z'));
    expect(JSON.stringify(r[0].payload)).not.toContain('Sertraline');
  });
});

describe('period reminders', () => {
  const period = { period_start_date: '2026-10-29', cycle_length: 28 }; // expected 2026-11-26

  it('the day before, in daytime only', () => {
    const d = data({ period });
    expect(planUserReminders(d, [sub()], new Date('2026-11-25T09:00:00Z')).map(r => r.key)).toEqual(['period:soon:2026-11-26']); // 10:00
    expect(planUserReminders(d, [sub()], new Date('2026-11-25T22:00:00Z'))).toEqual([]); // 23:00 quiet
    expect(planUserReminders(d, [sub()], new Date('2026-11-25T05:30:00Z'))).toEqual([]); // 06:30 quiet
    expect(planUserReminders(d, [sub()], new Date('2026-11-25T07:30:00Z'))).toEqual([]); // 08:30 before 09:00
  });

  it('late from 3 to 7 days, once per cycle', () => {
    const d = data({ period });
    const late = planUserReminders(d, [sub()], new Date('2026-11-29T10:00:00Z'));
    expect(late.map(r => r.key)).toEqual(['period:late:2026-11-26']);
    expect(late[0].payload.body).toContain('3 days');
    expect(planUserReminders(d, [sub()], new Date('2026-11-28T10:00:00Z'))).toEqual([]);
    expect(planUserReminders(d, [sub()], new Date('2026-12-10T10:00:00Z'))).toEqual([]);
  });

  it('not in pregnancy or menopause', () => {
    for (const lifeStage of ['pregnancy', 'postpartum', 'menopause']) {
      expect(planUserReminders(data({ period, lifeStage }), [sub()], new Date('2026-11-25T09:00:00Z'))).toEqual([]);
    }
  });
});

describe('visit reminders', () => {
  it('the day before, with her local time', () => {
    const appointments = [{ id: 'ap1', scheduled_at: '2026-11-27T13:30:00Z', status: 'scheduled' }];
    const r = planUserReminders(data({ appointments }), [sub()], new Date('2026-11-26T10:00:00Z'));
    expect(r.map(x => x.type)).toEqual(['appointment']);
    expect(r[0].payload.body).toContain('14:30');
    expect(r[0].payload.body).not.toMatch(/Dr\b/);
  });

  it('uses the Swiss calendar day, not UTC', () => {
    // 23:30 UTC on the 26th = 00:30 on the 27th in Zurich -> "tomorrow" there.
    const appointments = [{ id: 'ap2', scheduled_at: '2026-11-26T23:30:00Z', status: null }];
    expect(planUserReminders(data({ appointments }), [sub()], new Date('2026-11-26T10:00:00Z'))).toHaveLength(1);
    // Same rule as Visits wherever her phone is: the visit is on the 27th in Swiss time.
    expect(planUserReminders(data({ appointments }), [sub({ timezone: 'UTC' })], new Date('2026-11-26T10:00:00Z'))).toHaveLength(1);
  });

  it('abroad: the Swiss time, labelled "(Swiss time)", as on Visits', () => {
    // Fri 27 Nov 14:30 in Zurich; she is in New York (08:30 there).
    const appointments = [{ id: 'ap4', scheduled_at: '2026-11-27T13:30:00Z', status: 'scheduled' }];
    const ny = planUserReminders(data({ appointments }), [sub({ timezone: 'America/New_York' })], new Date('2026-11-26T15:00:00Z'));
    expect(ny.map(r => r.payload.body)).toEqual(['You have a visit tomorrow at 14:30 (Swiss time). Tap to prepare your questions.']);
    const home = planUserReminders(data({ appointments }), [sub()], new Date('2026-11-26T10:00:00Z'));
    expect(home[0].payload.body).toBe('You have a visit tomorrow at 14:30. Tap to prepare your questions.');
  });

  it('abroad: "tomorrow" is the Swiss day, like the Visits list', () => {
    // Thu 26 Nov 19:30 in New York = Fri 27 Nov 01:30 in Zurich; the visit is
    // Fri 14:30 Zurich, which Visits calls "Today": no "tomorrow" reminder.
    const appointments = [{ id: 'ap5', scheduled_at: '2026-11-27T13:30:00Z', status: 'scheduled' }];
    const late = planUserReminders(data({ appointments }), [sub({ timezone: 'America/New_York' })], new Date('2026-11-27T00:30:00Z'));
    expect(late.filter(r => r.type === 'appointment')).toEqual([]);
  });

  it('skips cancelled visits', () => {
    const appointments = [{ id: 'ap3', scheduled_at: '2026-11-27T13:30:00Z', status: 'Cancelled' }];
    expect(planUserReminders(data({ appointments }), [sub()], new Date('2026-11-26T10:00:00Z'))).toEqual([]);
  });
});

describe('opt-out and ownership', () => {
  const at = new Date('2026-11-26T07:05:00Z');

  it('respects a turned-off type', () => {
    expect(planUserReminders(data({ meds: [MED] }), [sub({ prefs: { medicine: false } })], at)).toEqual([]);
    expect(planUserReminders(data({ meds: [MED] }), [sub({ prefs: '{"medicine":false}' })], at)).toEqual([]);
  });

  it('sends only to the devices that kept the type on', () => {
    const r = planUserReminders(data({ meds: [MED] }), [
      sub({ id: 'phone' }),
      sub({ id: 'laptop', endpoint: 'https://push.example/A2', prefs: { medicine: false } }),
    ], at);
    expect(r[0].subscriptions.map(s => s.id)).toEqual(['phone']);
  });

  it('never targets another user\'s device or uses another user\'s medicine', () => {
    const other = sub({ id: 'sB', user_id: 'B', endpoint: 'https://push.example/B' });
    const medB = { id: 'mB', user_id: 'B', reminder_times: ['08:00'] };
    const r = planUserReminders(data({ meds: [MED, medB] }), [sub(), other], at);
    expect(r.map(x => x.key)).toEqual(['med:m1:2026-11-26:08:00']);
    expect(r.flatMap(x => x.subscriptions).every(s => s.user_id === 'A')).toBe(true);
    // A user with no device of her own gets nothing, even if others have one.
    expect(planUserReminders(data({ meds: [MED] }), [other], at)).toEqual([]);
  });

  it('defaults every type on except the opt-in IVF trigger reminder', () => {
    expect(parsePrefs(null)).toEqual({ medicine: true, pill: true, period: true, appointment: true, bookings: true, documents: true, ivf_trigger: false, checkups: true });
  });
});

describe('IVF trigger-shot reminders', () => {
  // Trigger at 21:30 Zurich on 20 Nov 2026 = 20:30Z.
  const T = '2026-11-20T20:30:00.000Z';
  const before = (min: number) => new Date(Date.parse(T) - min * 60_000);
  const optIn = (over: Partial<SubscriptionRow> = {}) => sub({ prefs: { ivf_trigger: true }, ...over });

  it('is opt-in: nothing without the switch', () => {
    expect(planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [sub()], before(60))).toEqual([]);
  });

  it('reminds in the 2 hours before and in the last 15 minutes, in her local time', () => {
    const early = planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [optIn()], before(110));
    expect(early.map(r => r.key)).toEqual([`ivf-trigger:${T}:hour`]);
    expect(early[0].payload.body).toBe('Your timed injection is at 21:30, within 2 hours.');
    expect(planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [optIn()], before(121))).toEqual([]);
    const hour = planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [optIn()], before(60));
    expect(hour.map(r => r.key)).toEqual([`ivf-trigger:${T}:hour`]);
    expect(hour[0].payload.body).toBe('Your timed injection is at 21:30, in about 1 hour.');
    expect(hour[0].payload.url).toBe('/dashboard/stage#ivf-trigger');
    expect(planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [optIn()], before(40))[0].payload.body).toBe('Your timed injection is at 21:30, within the hour.');
    const ten = planUserReminders(data({ lifeStage: 'ivf', ivfTriggerAt: T }), [optIn()], before(10));
    expect(ten.map(r => r.key)).toEqual([`ivf-trigger:${T}:ten`]);
    expect(ten[0].payload.body).toBe('Your timed injection is at 21:30, in 10 minutes.');
    expect(ten[0].ttlSeconds).toBe(600); // never shown after the injection time
    expect(planUserReminders(data({ ivfTriggerAt: T }), [optIn()], before(0))).toEqual([]);
  });

  it('is sent in quiet hours (the clinic chose the time) and stays discreet', () => {
    const late = '2026-11-20T22:30:00.000Z'; // 23:30 Zurich
    const r = planUserReminders(data({ ivfTriggerAt: late }), [optIn()], new Date(Date.parse(late) - 10 * 60_000));
    expect(r).toHaveLength(1);
    expect(`${r[0].payload.title} ${r[0].payload.body}`).not.toMatch(/ivf|trigger|ovitrelle|hcg/i);
  });

  it('a new time is a new reminder (keys carry the moment)', () => {
    const moved = '2026-11-20T21:00:00.000Z';
    const r = planUserReminders(data({ ivfTriggerAt: moved }), [optIn()], new Date(Date.parse(moved) - 60 * 60_000));
    expect(r[0].key).toBe(`ivf-trigger:${moved}:hour`);
  });

  it('uses the same windows as the app (src/lib/ivfJourney.ts)', () => {
    for (let m = 130; m >= -20; m--) {
      expect(triggerPushDue(T, before(m))).toEqual(dueTriggerPush(T, before(m)));
    }
    expect(triggerPushDue('garbage', before(10))).toBeNull();
  });
});

describe('Today-list reminders now sent to the phone (2026-11-28)', () => {
  const DAY_AT = new Date('2026-11-26T10:05:00Z'); // 11:05 in Zurich
  const keys = (r: ReturnType<typeof planUserReminders>) => r.map(x => x.key);

  it('a medicine pack running out: once per run-out day, no medicine name, Medicine switch', () => {
    const med = { id: 'm2', user_id: 'A', reminder_times: [], name: 'Iron', times_per_day: 1, pack_size: 30, pack_started_on: '2026-10-30' };
    const r = planUserReminders(data({ meds: [med] }), [sub()], DAY_AT);
    expect(keys(r)).toEqual(['supply:m2:2026-11-28']);
    expect(r[0].payload.body).toBe('A medicine pack runs out in 2 days. Tap to see which one.');
    expect(r[0].payload.body).not.toContain('Iron');
    expect(planUserReminders(data({ meds: [med] }), [sub({ prefs: { medicine: false } })], DAY_AT)).toEqual([]);
    // Womanie picks the time: never before 09:00 or in quiet hours.
    expect(planUserReminders(data({ meds: [med] }), [sub()], new Date('2026-11-26T07:05:00Z'))).toEqual([]);
    expect(planUserReminders(data({ meds: [med] }), [sub()], new Date('2026-11-26T21:30:00Z'))).toEqual([]);
    // A course end date counts too; nothing when neither is known.
    const course = { id: 'm3', user_id: 'A', reminder_times: [], name: 'Antibiotic', ends_on: '2026-11-26' };
    expect(planUserReminders(data({ meds: [course] }), [sub()], DAY_AT)[0].payload.body).toBe('A medicine course ends today. Tap to see which one.');
    expect(planUserReminders(data({ meds: [{ id: 'm4', user_id: 'A', reminder_times: [], name: 'X' }] }), [sub()], DAY_AT)).toEqual([]);
  });

  it('pregnancy vaccinations due now (account-synced marks), one push per set of due vaccinations', () => {
    // Due 2027-02-04 -> week 30 on 26 Nov 2026: Tdap and flu are in their window; flu is marked received.
    // COVID-19 is never pushed: BAG Update 2026 (28 Sep 2026) recommends it only with a risk condition or after a talk with the doctor.
    const preg = data({ lifeStage: 'pregnancy', pregnancyDueDate: '2027-02-04', pregVaccines: JSON.stringify({ flu: { receivedDate: '2026-10-01' } }) });
    const r = planUserReminders(preg, [sub()], DAY_AT);
    expect(keys(r)).toEqual(['pregvax:2027-02-04:tdap']);
    expect(r[0].type).toBe('checkups');
    expect(r[0].payload.body).toBe('A vaccination is recommended around this week. Tap to see which one.');
    expect(r[0].payload.url).toBe('/dashboard/stage#vaccinations');
    // "Not now" and received marks hide them; the switch turns them off; other stages get none.
    expect(planUserReminders({ ...preg, pregVaccines: { tdap: { declined: true }, covid: { receivedDate: '2026-11-01' }, flu: { declined: true } } }, [sub()], DAY_AT)).toEqual([]);
    expect(planUserReminders(preg, [sub({ prefs: { checkups: false } })], DAY_AT)).toEqual([]);
    expect(planUserReminders({ ...preg, pregVaccines: undefined }, [sub()], DAY_AT)).toEqual([]); // marks unreadable: no guess
    expect(planUserReminders({ ...preg, lifeStage: 'postpartum' }, [sub()], DAY_AT).filter(x => x.key.startsWith('pregvax'))).toEqual([]);
  });

  it('a baby at a common vaccination age with nothing logged: once per baby and age', () => {
    const pp = data({ lifeStage: 'postpartum', babies: [{ id: 'b1', name: 'Mia', birth_date: '2026-09-24' }] });
    const r = planUserReminders(pp, [sub()], DAY_AT);
    expect(keys(r)).toEqual(['babyvax:b1:2 months']);
    expect(r[0].payload.body).toBe('Mia is 2 months: a common age for vaccinations. Check the vaccine booklet.');
    expect(planUserReminders(data({ lifeStage: 'postpartum', babies: [{ id: 'b1', name: 'Mia', birth_date: '2026-09-24', lastVaccineAt: '2026-11-25T10:00:00Z' }] }), [sub()], DAY_AT)).toEqual([]);
  });

  it('baby vaccinations continue after she switches stage, while the baby is under 2 years', () => {
    // 26 Nov 2026: a baby born 26 Feb 2026 is 9 months, born 26 Nov 2025 is 1 year.
    for (const lifeStage of ['menstrual-cycle', 'contraception', 'trying-to-conceive', 'pregnancy', 'menopause', null]) {
      const nine = planUserReminders(data({ lifeStage, babies: [{ id: 'b9', name: 'Mia', birth_date: '2026-02-26' }] }), [sub()], DAY_AT)
        .filter(x => x.key.startsWith('babyvax'));
      expect(keys(nine)).toEqual(['babyvax:b9:9 months']);
      expect(nine[0].payload.body).toBe('Mia is 9 months: a common age for vaccinations. Check the vaccine booklet.');
      const twelve = planUserReminders(data({ lifeStage, babies: [{ id: 'b12', name: 'Leo', birth_date: '2025-11-26' }] }), [sub()], DAY_AT)
        .filter(x => x.key.startsWith('babyvax'));
      expect(keys(twelve)).toEqual(['babyvax:b12:1 year']);
    }
    // Same key as in postpartum: the stage switch never re-sends one she already got.
    expect(keys(planUserReminders(data({ lifeStage: 'postpartum', babies: [{ id: 'b9', name: 'Mia', birth_date: '2026-02-26' }] }), [sub()], DAY_AT)))
      .toEqual(['babyvax:b9:9 months']);
    // Logged, switched off, or no birth date: nothing, in any stage.
    const other = { lifeStage: 'menstrual-cycle' };
    expect(planUserReminders(data({ ...other, babies: [{ id: 'b9', name: 'Mia', birth_date: '2026-02-26', lastVaccineAt: '2026-11-20T10:00:00Z' }] }), [sub()], DAY_AT)).toEqual([]);
    expect(planUserReminders(data({ ...other, babies: [{ id: 'b9', name: 'Mia', birth_date: '2026-02-26' }] }), [sub({ prefs: { checkups: false } })], DAY_AT)).toEqual([]);
    expect(planUserReminders(data({ ...other, babies: [{ id: 'b0', name: 'Mia', birth_date: null }] }), [sub()], DAY_AT)).toEqual([]);
    // A child of 2 or older gets none.
    expect(planUserReminders(data({ ...other, babies: [{ id: 'old', name: 'Anna', birth_date: '2024-11-26' }] }), [sub()], DAY_AT)).toEqual([]);
  });

  it('underTwo: from the birth day until the day before the 2nd birthday', () => {
    const now = new Date(2026, 10, 26, 11, 5);
    expect(underTwo('2026-11-26', now)).toBe(true);
    expect(underTwo('2024-11-27', now)).toBe(true);
    expect(underTwo('2024-11-26', now)).toBe(false);
    expect(underTwo('2026-12-01', now)).toBe(false); // not born yet
    expect(underTwo(null, now)).toBe(false);
  });

  it('the 6-week postnatal check: weeks 5-8 after the birth, no visit since, milestone not ticked', () => {
    const known = { visitTimes: [], postpartumMilestones: null };
    const pp = data({ lifeStage: 'postpartum', birthAt: '2026-10-15T08:00:00Z', ...known });
    const r = planUserReminders(pp, [sub()], DAY_AT);
    expect(keys(r)).toEqual(['postnatal:2026-10-15']);
    expect(r[0].payload.url).toBe('/dashboard/stage#recovery');
    expect(planUserReminders({ ...pp, visitTimes: ['2026-11-20T09:00:00Z'] }, [sub()], DAY_AT)).toEqual([]);
    expect(planUserReminders({ ...pp, visitTimes: ['2026-10-01T09:00:00Z'] }, [sub()], DAY_AT)).toHaveLength(1); // a visit before the birth does not count
    expect(planUserReminders({ ...pp, postpartumMilestones: JSON.stringify({ 'six-week-visit': true }) }, [sub()], DAY_AT)).toEqual([]);
    expect(planUserReminders(pp, [sub({ prefs: { checkups: false } })], DAY_AT)).toEqual([]);
    // The birth day is HER calendar day: 23:30Z on 14 Oct is 00:30 on 15 Oct in Zurich.
    expect(keys(planUserReminders(data({ lifeStage: 'postpartum', birthAt: '2026-10-14T23:30:00Z', ...known }), [sub()], DAY_AT))).toEqual(['postnatal:2026-10-15']);
    // Without a birth record, the youngest baby's birth date is used.
    expect(keys(planUserReminders(data({ lifeStage: 'postpartum', birthAt: null, babies: [{ id: 'b2', name: 'Leo', birth_date: '2026-10-15' }], ...known }), [sub()], DAY_AT))).toEqual(['postnatal:2026-10-15']);
    // Anything unreadable (undefined): no guess, no push.
    expect(planUserReminders({ ...pp, visitTimes: undefined }, [sub()], DAY_AT)).toEqual([]);
    expect(planUserReminders({ ...pp, postpartumMilestones: undefined }, [sub()], DAY_AT)).toEqual([]);
  });

  it('reads her calendar day in her timezone', () => {
    const t = new Date('2026-11-26T23:30:00Z'); // still 26 Nov in New York (18:30), 27 Nov in Zurich (quiet hours)
    expect(wallClock(t, 'America/New_York').getDate()).toBe(26);
    expect(wallClock(t, 'Europe/Zurich').getDate()).toBe(27);
    expect(appDataValue('{"a":1}')).toEqual({ a: 1 });
    expect(appDataValue({ a: 1 })).toEqual({ a: 1 });
    expect(appDataValue('not json')).toBeNull();
  });
});
