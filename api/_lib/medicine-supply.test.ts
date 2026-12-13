import { describe, it, expect } from 'vitest';
import {
  supplyEnd,
  supplyLabel,
  supplyReminders,
  supplyNote,
  REFILL_WINDOW_DAYS,
  ymd,
  type SupplyMed,
} from './medicine-supply.js';

// Fixed reference date to keep tests deterministic.
const NOW = new Date(2025, 5, 15); // 2025-06-15 (month is 0-indexed)

describe('supplyEnd', () => {
  it('returns null when no supply fields are set', () => {
    expect(supplyEnd({ name: 'Iron' })).toBeNull();
  });

  it('returns null when pack fields are present but times_per_day is missing', () => {
    expect(supplyEnd({ name: 'Iron', pack_size: 28, pack_started_on: '2025-06-01' })).toBeNull();
  });

  it('returns null when pack fields are present but pack_size is zero', () => {
    expect(supplyEnd({ name: 'Iron', pack_size: 0, pack_started_on: '2025-06-01', times_per_day: 1 })).toBeNull();
  });

  it('returns null when times_per_day is zero', () => {
    expect(supplyEnd({ name: 'Iron', pack_size: 28, pack_started_on: '2025-06-01', times_per_day: 0 })).toBeNull();
  });

  it('returns null when pack_started_on is missing', () => {
    expect(supplyEnd({ name: 'Iron', pack_size: 28, times_per_day: 1 })).toBeNull();
  });

  it('returns course end when only ends_on is set', () => {
    const result = supplyEnd({ name: 'Iron', ends_on: '2025-06-20' });
    expect(result).toEqual({ kind: 'course', lastDay: '2025-06-20' });
  });

  it('calculates pack last day: start + ceil(size/perDay) - 1 days', () => {
    // 28 pills, 1/day → 28 days → last day = June 1 + 27 = June 28
    const result = supplyEnd({ name: 'Iron', pack_size: 28, pack_started_on: '2025-06-01', times_per_day: 1 });
    expect(result).toEqual({ kind: 'pack', lastDay: '2025-06-28' });
  });

  it('calculates pack last day for twice-daily: 28 pills, 2/day → 14 days', () => {
    // 28 pills, 2/day → 14 days → last day = June 1 + 13 = June 14
    const result = supplyEnd({ name: 'Iron', pack_size: 28, pack_started_on: '2025-06-01', times_per_day: 2 });
    expect(result).toEqual({ kind: 'pack', lastDay: '2025-06-14' });
  });

  it('uses ceil division: 7 pills, 2/day → 4 days (not 3.5)', () => {
    // ceil(7/2) = 4 → last day = June 1 + 3 = June 4
    const result = supplyEnd({ name: 'Iron', pack_size: 7, pack_started_on: '2025-06-01', times_per_day: 2 });
    expect(result).toEqual({ kind: 'pack', lastDay: '2025-06-04' });
  });

  it('returns the earlier of course and pack when both are present', () => {
    // Pack runs out June 14, course ends June 20 → pack is earlier
    const result = supplyEnd({
      name: 'Iron',
      ends_on: '2025-06-20',
      pack_size: 28,
      pack_started_on: '2025-06-01',
      times_per_day: 2,
    });
    expect(result).toEqual({ kind: 'pack', lastDay: '2025-06-14' });
  });

  it('returns course when it ends before the pack', () => {
    // Course ends June 10, pack would last until June 28 → course is earlier
    const result = supplyEnd({
      name: 'Iron',
      ends_on: '2025-06-10',
      pack_size: 28,
      pack_started_on: '2025-06-01',
      times_per_day: 1,
    });
    expect(result).toEqual({ kind: 'course', lastDay: '2025-06-10' });
  });
});

describe('supplyLabel', () => {
  it('course, 0 days left: last day today', () => {
    expect(supplyLabel('Iron', { kind: 'course', lastDay: '2025-06-15' }, 0))
      .toBe('Iron: last day of the course today');
  });

  it('course, 1 day left: last day tomorrow', () => {
    expect(supplyLabel('Iron', { kind: 'course', lastDay: '2025-06-16' }, 1))
      .toBe('Iron: last day of the course tomorrow');
  });

  it('course, 3 days left: in N days', () => {
    expect(supplyLabel('Iron', { kind: 'course', lastDay: '2025-06-18' }, 3))
      .toBe('Iron: last day of the course in 3 days');
  });

  it('pack, 0 days left: last dose today', () => {
    expect(supplyLabel('Ibuprofen', { kind: 'pack', lastDay: '2025-06-15' }, 0))
      .toBe('Ibuprofen: last dose of this pack today');
  });

  it('pack, 1 day left: runs out tomorrow', () => {
    expect(supplyLabel('Ibuprofen', { kind: 'pack', lastDay: '2025-06-16' }, 1))
      .toBe('Ibuprofen: pack runs out tomorrow');
  });

  it('pack, 3 days left: runs out in N days', () => {
    expect(supplyLabel('Ibuprofen', { kind: 'pack', lastDay: '2025-06-18' }, 3))
      .toBe('Ibuprofen: pack runs out in 3 days');
  });
});

describe('supplyReminders', () => {
  const withinWindow: SupplyMed = {
    name: 'Iron',
    ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 2)),
  };
  const exactlyAtBoundary: SupplyMed = {
    name: 'Folic Acid',
    ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + REFILL_WINDOW_DAYS)),
  };
  const justOutside: SupplyMed = {
    name: 'Vitamin D',
    ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + REFILL_WINDOW_DAYS + 1)),
  };
  const alreadyOver: SupplyMed = {
    name: 'B12',
    ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 1)),
  };

  it('returns empty array for empty input', () => {
    expect(supplyReminders([], NOW)).toEqual([]);
  });

  it('skips a medicine with no name', () => {
    expect(supplyReminders([{ name: '', ends_on: '2025-06-15' }], NOW)).toEqual([]);
  });

  it('skips a medicine with only whitespace name', () => {
    expect(supplyReminders([{ name: '   ', ends_on: '2025-06-15' }], NOW)).toEqual([]);
  });

  it('skips a medicine with no supply info', () => {
    expect(supplyReminders([{ name: 'Iron' }], NOW)).toEqual([]);
  });

  it('includes a medicine ending within the refill window', () => {
    const results = supplyReminders([withinWindow], NOW);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Iron');
    expect(results[0].daysLeft).toBe(2);
  });

  it('includes a medicine ending exactly at the window boundary', () => {
    const results = supplyReminders([exactlyAtBoundary], NOW);
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Folic Acid');
    expect(results[0].daysLeft).toBe(REFILL_WINDOW_DAYS);
  });

  it('excludes a medicine ending one day beyond the window', () => {
    const results = supplyReminders([justOutside], NOW);
    expect(results).toHaveLength(0);
  });

  it('excludes a medicine whose supply already ran out', () => {
    const results = supplyReminders([alreadyOver], NOW);
    expect(results).toHaveLength(0);
  });

  it('includes a medicine ending today (daysLeft = 0)', () => {
    const today: SupplyMed = { name: 'Aspirin', ends_on: ymd(NOW) };
    const results = supplyReminders([today], NOW);
    expect(results).toHaveLength(1);
    expect(results[0].daysLeft).toBe(0);
  });

  it('sorts by daysLeft ascending, then name alphabetically', () => {
    const a: SupplyMed = { name: 'Zinc', ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 1)) };
    const b: SupplyMed = { name: 'Aspirin', ends_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 1)) };
    const c: SupplyMed = { name: 'Ibuprofen', ends_on: ymd(NOW) };
    const results = supplyReminders([a, b, c], NOW);
    expect(results.map(r => r.name)).toEqual(['Ibuprofen', 'Aspirin', 'Zinc']);
  });

  it('label reflects the kind and timing correctly', () => {
    const results = supplyReminders([withinWindow], NOW);
    expect(results[0].label).toBe('Iron: last day of the course in 2 days');
  });

  it('pack-based supply calculates daysLeft correctly', () => {
    // 7 pills, 1/day, started 5 days ago → last day is day+1 from now (daysLeft=1)
    const pack: SupplyMed = {
      name: 'Metformin',
      pack_size: 7,
      times_per_day: 1,
      pack_started_on: ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 5)),
    };
    const results = supplyReminders([pack], NOW);
    expect(results).toHaveLength(1);
    expect(results[0].daysLeft).toBe(1);
    expect(results[0].kind).toBe('pack');
  });
});

describe('supplyNote', () => {
  it('returns null when no supply info is set', () => {
    expect(supplyNote({ name: 'Iron' })).toBeNull();
  });

  it('returns "Course ends <date>" for course end', () => {
    const note = supplyNote({ name: 'Iron', ends_on: '2025-12-02' }, 'en-GB');
    expect(note).toMatch(/^Course ends/);
    expect(note).toMatch(/2 Dec/);
  });

  it('returns "Pack lasts until <date>" for pack end', () => {
    const note = supplyNote(
      { name: 'Iron', pack_size: 28, pack_started_on: '2025-11-04', times_per_day: 1 },
      'en-GB',
    );
    // 28 pills, 1/day → last day = Dec 1
    expect(note).toMatch(/^Pack lasts until/);
    expect(note).toMatch(/1 Dec/);
  });
});
