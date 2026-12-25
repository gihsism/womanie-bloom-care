// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { visitRowsAt, visitQuestionCounts, visitStateFrom, readPrepChecked } from './useTodaySignals';
import { nextVisitAhead } from '@/lib/visitAhead';
import { todayItems } from '@/lib/todayItems';

// Home's visit rows are read against the clock (the hook re-reads them
// every minute), not frozen at the time Home loaded.

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);
const visit = (d: Date, extra: Partial<{ status: string | null; duration: number | null }> = {}) =>
  ({ scheduled_at: d.toISOString(), status: 'scheduled', duration: 30, ...extra });

describe('visitRowsAt', () => {
  it('keeps a visit in progress as today, and drops it once it is over', () => {
    const list = [visit(at(30, 10))];
    expect(visitRowsAt(list, at(30, 10, 20).getTime()).appointmentToday?.getHours()).toBe(10);
    expect(visitRowsAt(list, at(30, 10, 45).getTime()).appointmentToday).toBeNull();
  });

  it("turns tomorrow's visit into today's after midnight", () => {
    const list = [visit(new Date(2026, 11, 1, 9, 0))];
    // 22:00 UTC = 23:00 CET — still Nov 30 in Swiss time (23:00 UTC = midnight CET, already Dec 1).
    const before = visitRowsAt(list, at(30, 22).getTime());
    expect(before.appointmentToday).toBeNull();
    expect(before.nextVisit?.getDate()).toBe(1);
    const after = visitRowsAt(list, new Date(2026, 11, 1, 0, 10).getTime());
    expect(after.appointmentToday?.getHours()).toBe(9);
    expect(after.nextVisit).toBeNull();
  });

  it('a visit running across midnight stays today\'s, as it stays "now" on Visits (QA 2026-12-25)', () => {
    // 23:45 Swiss time on 24 Dec, 60 minutes; the next one on 26 Dec.
    const late = visit(new Date('2026-12-24T23:45:00+01:00'), { duration: 60 });
    const later = visit(new Date('2026-12-26T10:00:00+01:00'));
    const list = [later, late];
    // Zurich-offset instants: the test reads the same under any TZ.
    const t = Date.parse('2026-12-25T00:15:00+01:00');
    const rows = visitRowsAt(list, t);
    expect(rows.appointmentToday?.toISOString()).toBe(late.scheduled_at);
    // Visits' "Your next visit" is the same visit.
    expect(nextVisitAhead(list, t)?.scheduled_at).toBe(late.scheduled_at);
    // ...and it no longer hides the real next visit.
    expect(rows.nextVisit?.toISOString()).toBe(later.scheduled_at);
    const items = todayItems('menstrual-cycle', { now: new Date(t), visitOutside: false, ...rows });
    expect(items.find(i => i.id === 'visit-today')?.label).toBe('Visit now, started at 23:45');
    // Once it is over (00:45) the row goes and the 26 Dec visit stays next.
    const over = visitRowsAt(list, Date.parse('2026-12-25T00:46:00+01:00'));
    expect(over.appointmentToday).toBeNull();
    expect(over.nextVisit?.toISOString()).toBe(later.scheduled_at);
  });

  it('skips cancelled and closed visits; picks the soonest', () => {
    const list = [
      visit(at(30, 15)),
      visit(at(30, 11), { status: 'cancelled' }),
      visit(at(30, 12), { status: 'completed' }),
      visit(new Date(2026, 11, 3, 9)),
      visit(new Date(2026, 11, 2, 9), { status: 'cancelled' }),
    ];
    const rows = visitRowsAt(list, at(30, 9).getTime());
    expect(rows.appointmentToday?.getHours()).toBe(15);
    expect(rows.nextVisit?.getDate()).toBe(3);
  });
});

describe('visit rows: ids and questions to bring', () => {
  const now = at(30, 9).getTime();
  const withId = (id: number, d: Date, extra: Partial<{ status: string | null; duration: number | null }> = {}) => ({ id, ...visit(d, extra) });

  it('visitRowsAt returns the ids of today\'s and the next visit', () => {
    const rows = visitRowsAt([withId(1, at(30, 15)), withId(2, at(32, 10))], now);
    expect(rows.appointmentTodayId).toBe('1');
    expect(rows.nextVisitId).toBe('2');
    expect(visitRowsAt([], now)).toMatchObject({ appointmentTodayId: null, nextVisitId: null });
  });

  it('counts the questions of each row, and brings back unasked ones from a cancelled visit', () => {
    const all = [withId(9, at(28, 10), { status: 'cancelled' }), withId(1, at(30, 15)), withId(2, at(32, 10))];
    const qRows = [
      { appointment_id: '9', questions: [{ id: 'a', text: 'Is my iron ok?', asked: false }] },
      { appointment_id: '2', questions: [{ id: 'b', text: 'Scan results?', asked: false }, { id: 'c', text: 'Done', asked: true }] },
    ];
    const ids = visitRowsAt(all.filter(v => v.status !== 'cancelled'), now);
    expect(visitQuestionCounts(qRows, all, ids, now)).toEqual({ appointmentTodayQuestions: 1, nextVisitQuestions: 1 });
  });
});

describe('visitStateFrom / readPrepChecked / next visit', () => {
  it('keeps cancelled visits in the full list, out of the active one', () => {
    const resp = { appointments: [{ id: 1, scheduled_at: 'x', status: 'cancelled', duration: 30 }, { id: 2, scheduled_at: 'y', status: 'scheduled', duration: 30 }] };
    const st = visitStateFrom(resp, { data: [{ appointment_id: '2', questions: [] }], error: null });
    expect(st.allVisits.map(v => v.id)).toEqual([1, 2]);
    expect(st.activeVisits.map(v => v.id)).toEqual([2]);
    expect(st.questionRows).toHaveLength(1);
  });

  it('a failed questions read gives no rows (no count); junk responses give empty lists', () => {
    expect(visitStateFrom({ appointments: [] }, { data: [{ appointment_id: '2', questions: [] }], error: { message: 'no table' } }).questionRows).toEqual([]);
    expect(visitStateFrom(null, null)).toEqual({ allVisits: [], activeVisits: [], questionRows: [] });
    expect(visitStateFrom({ appointments: 'nope' }, { data: 'nope' }).allVisits).toEqual([]);
  });

  it('readPrepChecked reads the card ticks and survives junk', () => {
    localStorage.setItem('womanie_visit_prep_checked_u1', JSON.stringify({ 'own:1': true }));
    expect(readPrepChecked('u1')).toEqual({ 'own:1': true });
    localStorage.setItem('womanie_visit_prep_checked_u1', 'not json');
    expect(readPrepChecked('u1')).toEqual({});
    localStorage.setItem('womanie_visit_prep_checked_u1', '[1]');
    expect(readPrepChecked('u1')).toEqual({});
    expect(readPrepChecked('nobody')).toEqual({});
    localStorage.removeItem('womanie_visit_prep_checked_u1');
  });

  it('a completed or no-show visit on a later day is not the next visit', () => {
    const now = at(30, 9).getTime();
    const list = [
      { id: 5, ...visit(at(31, 10), { status: 'completed' }) },
      { id: 6, ...visit(at(32, 10), { status: 'no_show' }) },
      { id: 7, ...visit(at(33, 10)) },
    ];
    expect(visitRowsAt(list, now).nextVisitId).toBe('7');
  });
});
