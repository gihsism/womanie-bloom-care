// The phone is in New York for this whole file: Home's visit rows must
// still say the Swiss day and time of a visit, as Visits does, labelled
// "(Swiss time)". Set before any Date is built (Node reads TZ lazily).
process.env.TZ = 'America/New_York';

import { describe, it, expect } from 'vitest';
import { todayItems } from './todayItems';
import { visitRowsAt } from '@/hooks/useTodaySignals';

const visit = (iso: string) => ({ scheduled_at: iso, status: 'scheduled', duration: 30 });

describe("Home's visit rows on a phone outside Switzerland", () => {
  it('shows the Swiss time with "(Swiss time)"', () => {
    // Mon 23 Nov 2026 08:00 in Zurich = 02:00 in New York.
    const now = new Date('2026-11-23T07:00:00Z');
    const [today] = todayItems('pregnancy', { now, appointmentToday: new Date('2026-11-23T13:05:00Z') });
    expect(today.label).toBe('Visit today at 14:05 (Swiss time)');
    const [tom] = todayItems('ivf', { now, nextVisit: new Date('2026-11-24T07:00:00Z') });
    expect(tom.label).toBe('Visit tomorrow at 08:00 (Swiss time)');
    const [week] = todayItems('ivf', { now, nextVisit: new Date('2026-11-30T07:00:00Z') });
    expect(week.label).toBe('Visit next Monday at 08:00 (Swiss time)');
  });

  it('counts the days in Swiss time, like Visits', () => {
    // Mon 23 Nov 20:00 in New York = Tue 24 Nov 02:00 in Zurich; the visit is
    // Tue 10:00 in Zurich: "today" there (Visits says Today), not "tomorrow".
    const now = new Date('2026-11-24T01:00:00Z');
    const rows = visitRowsAt([visit('2026-11-24T09:00:00Z')], now.getTime());
    expect(rows.nextVisit).toBeNull();
    const [row] = todayItems('ivf', { now, ...rows });
    expect(row.label).toBe('Visit today at 10:00 (Swiss time)');
    // Thu 26 Nov 10:00 in Zurich: two Swiss days ahead -> "on Thursday".
    const later = visitRowsAt([visit('2026-11-26T09:00:00Z')], now.getTime());
    expect(todayItems('ivf', { now, ...later })[0].label).toBe('Visit on Thursday at 10:00 (Swiss time)');
  });

  it('no label when the caller says the phone shows Swiss time', () => {
    const now = new Date('2026-11-23T07:00:00Z');
    const [today] = todayItems('pregnancy', { now, appointmentToday: new Date('2026-11-23T13:05:00Z'), visitOutside: false });
    expect(today.label).toBe('Visit today at 14:05');
  });
});
