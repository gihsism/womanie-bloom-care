import { describe, it, expect } from 'vitest';
import { babyToLink, birthGrowthEntry, needsBabyChoice, youngestBaby, youngestBirthDate } from './babies';

describe('youngestBaby', () => {
  it('picks the latest birth date, whatever order they were added in', () => {
    expect(youngestBaby([{ id: 'a', birth_date: '2026-10-01' }, { id: 'b', birth_date: '2023-02-01' }])?.id).toBe('a');
    expect(youngestBaby([{ id: 'a', birth_date: '2023-02-01' }, { id: 'b', birth_date: '2026-10-01' }])?.id).toBe('b');
  });
  it('a baby with a date beats one without; with no dates, the one added last', () => {
    expect(youngestBaby([{ id: 'a', birth_date: '2026-10-01' }, { id: 'b', birth_date: null }])?.id).toBe('a');
    expect(youngestBaby([{ id: 'a', birth_date: null }, { id: 'b', birth_date: null }])?.id).toBe('b');
  });
  it('twins (same date): the one added last; none: null', () => {
    expect(youngestBaby([{ id: 'a', birth_date: '2026-10-01' }, { id: 'b', birth_date: '2026-10-01' }])?.id).toBe('b');
    expect(youngestBaby([])).toBeNull();
  });
  it('youngestBirthDate ignores bad dates', () => {
    expect(youngestBirthDate(['2024-01-01', 'nope', null, '2026-03-04T10:00:00Z'])).toBe('2026-03-04');
  });
});

describe('babyToLink', () => {
  it('links the baby with the same birth date', () => {
    expect(babyToLink([{ id: 'old', birth_date: '2022-05-01' }, { id: 'new', birth_date: '2026-11-30' }], '2026-11-30')?.id).toBe('new');
  });
  it('links her only baby when that baby has no birth date yet, or the record has none', () => {
    expect(babyToLink([{ id: 'a', birth_date: null }], '2026-11-30')?.id).toBe('a');
    expect(babyToLink([{ id: 'a', birth_date: '2026-11-30' }], null)?.id).toBe('a');
  });
  it('never links an older child with another birth date, nor guesses between several', () => {
    expect(babyToLink([{ id: 'old', birth_date: '2022-05-01' }], '2026-11-30')).toBeNull();
    expect(babyToLink([{ id: 'a', birth_date: null }, { id: 'b', birth_date: null }], '2026-11-30')).toBeNull();
    expect(babyToLink([], '2026-11-30')).toBeNull();
  });
});

describe('birthGrowthEntry', () => {
  it('weight and length at the birth date, noon local time', () => {
    expect(birthGrowthEntry('2026-11-30', 3400, 50, [])).toEqual({
      occurred_at: new Date('2026-11-30T12:00:00').toISOString(),
      data: { weight_g: 3400, length_cm: 50, head_cm: null, source: 'birth_record' },
    });
    expect(birthGrowthEntry('2026-11-30', null, 50, ['2026-12-05'])?.data.weight_g).toBeNull();
  });
  it('nothing when that day already has an entry, or nothing to add', () => {
    expect(birthGrowthEntry('2026-11-30', 3400, 50, ['2026-11-30'])).toBeNull();
    expect(birthGrowthEntry('2026-11-30', null, null, [])).toBeNull();
    expect(birthGrowthEntry('2026-11-30', 0, null, [])).toBeNull();
    expect(birthGrowthEntry(null, 3400, 50, [])).toBeNull();
  });
});

describe('needsBabyChoice', () => {
  const two = [{ id: 'a', birth_date: '2022-04-01' }, { id: 'b', birth_date: '2024-06-10' }];
  it('asks only with several babies and none on this birth date', () => {
    expect(needsBabyChoice(two, '2026-11-30')).toBe(true);
    expect(needsBabyChoice(two, null)).toBe(true);
    expect(needsBabyChoice(two, '2024-06-10')).toBe(false);
    expect(needsBabyChoice([{ id: 'old', birth_date: '2022-04-01' }], '2026-11-30')).toBe(false);
    expect(needsBabyChoice([], '2026-11-30')).toBe(false);
  });
});
