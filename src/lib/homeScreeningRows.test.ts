import { describe, expect, it } from 'vitest';
import { homeScreeningRows } from './homeScreeningRows';

describe('homeScreeningRows', () => {
  const now = new Date(2026, 11, 7, 10);
  const store: Record<string, unknown> = {
    womanie_basic_info_u1: { dateOfBirth: '1990-05-01' },
    womanie_cervical_u1: [{ date: '2023-01-10', test: 'pap', result: 'normal' }],
    womanie_breast_awareness_u1: { on: true, last: null },
  };
  const read = <T,>(k: string) => (store[k] ?? null) as T | null;
  it('reads the keys of both cards', () => {
    expect(homeScreeningRows('u1', 'menstrual-cycle', '2026-12-01', read, now)).toEqual({
      cervicalDue: { label: 'Cervical screening is due again: time to book', overdue: true },
      breastCheck: true,
    });
  });
  it('nothing for a stage without them', () => {
    expect(homeScreeningRows('u1', 'pregnancy', null, read, now)).toEqual({ cervicalDue: null, breastCheck: false });
  });
});
