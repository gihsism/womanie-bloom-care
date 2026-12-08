import { describe, it, expect } from 'vitest';
import { visitRowsAt } from './useTodaySignals';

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
