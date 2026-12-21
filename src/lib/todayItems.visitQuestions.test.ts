import { describe, it, expect } from 'vitest';
import { wallTimeToUtc } from '@/lib/practiceTime';
import { todayItems, visitLabel } from './todayItems';

// The visit rows carry the number of her own questions to bring.

const NOW = new Date(2026, 10, 23, 9, 0);
const at = (days: number, h = 10, m = 30) => wallTimeToUtc(2026, 11, 23 + days, h, m);
const label = (id: string, s: Parameters<typeof todayItems>[1]) =>
  todayItems('menstrual-cycle', { now: NOW, visitOutside: false, ...s }).find(i => i.id === id)?.label;

describe('visit rows with questions to bring', () => {
  it('today: "Visit today at 14:00: 3 questions to bring"', () => {
    expect(label('visit-today', { appointmentToday: at(0, 14, 0), appointmentTodayQuestions: 3 }))
      .toBe('Visit today at 14:00: 3 questions to bring');
  });

  it('upcoming: one question in the singular', () => {
    expect(label('visit-soon', { nextVisit: at(1, 9, 15), nextVisitQuestions: 1 }))
      .toBe('Visit tomorrow at 09:15: 1 question to bring');
  });

  it('no questions: the row reads as before', () => {
    expect(label('visit-today', { appointmentToday: at(0, 14, 0), appointmentTodayQuestions: 0 })).toBe('Visit today at 14:00');
    expect(label('visit-soon', { nextVisit: at(2) })).toMatch(/^Visit on \w+ at 10:30$/);
  });

  it('each row uses its own visit\'s count', () => {
    const s = { appointmentToday: at(0, 14, 0), appointmentTodayQuestions: 2, nextVisit: at(1), nextVisitQuestions: 0 };
    expect(label('visit-today', s)).toBe('Visit today at 14:00: 2 questions to bring');
    expect(label('visit-soon', s)).toBe('Visit tomorrow at 10:30');
  });

  it('stays one line: shortens, then leaves the count off rather than cutting a word', () => {
    expect(visitLabel('next Wednesday at 14:30 (Swiss time)', 12)).toBe('Visit next Wednesday at 14:30 (Swiss time): 12 questions');
    const long = 'next Wednesday at 14:30 (Swiss time) and a bit';
    expect(visitLabel(long, 3)).toBe(`Visit ${long}`);
    for (const n of [1, 9, 20]) expect(visitLabel('next Wednesday at 14:30 (Swiss time)', n).length).toBeLessThanOrEqual(60);
  });
});
