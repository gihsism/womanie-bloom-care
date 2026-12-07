import { describe, expect, it } from 'vitest';
import { rankedTodayItems } from './todayItems';

describe('Today: cervical screening row', () => {
  const now = new Date(2026, 11, 7, 10, 0);
  it('shows the due row as a heads-up, linking to the card', () => {
    const items = rankedTodayItems('menstrual-cycle', { now, cervicalDue: { label: 'Cervical screening is due again: time to book', overdue: true }, lastMoodLog: now });
    expect(items).toContainEqual({ id: 'cervical-due', label: 'Cervical screening is due again: time to book', target: '/dashboard/stage#cervical-screening' });
  });
  it('no row without the signal', () => {
    expect(rankedTodayItems('menstrual-cycle', { now, lastMoodLog: now }).map(i => i.id)).not.toContain('cervical-due');
  });
});
