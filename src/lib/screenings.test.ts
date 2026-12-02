import { describe, it, expect } from 'vitest';
import { parseScreeningRecords, screeningStatus, screeningsDueForHome, SCREENING_SCHEDULE } from './screenings';

const TODAY = new Date(2026, 11, 2); // 2 Dec 2026

describe('screening status (the Preventive screening card)', () => {
  it('never / overdue / due soon (60 days) / up to date', () => {
    expect(screeningStatus(undefined, 24, TODAY).status).toBe('never');
    expect(screeningStatus({ lastDone: null }, 24, TODAY).status).toBe('never');
    expect(screeningStatus({ lastDone: '2024-11-01' }, 24, TODAY)).toMatchObject({ status: 'overdue', daysUntilDue: -31 });
    expect(screeningStatus({ lastDone: '2025-01-20' }, 24, TODAY).status).toBe('due-soon');
    expect(screeningStatus({ lastDone: '2026-01-20' }, 24, TODAY).status).toBe('up-to-date');
  });

  it('keeps every screening the card listed, with its interval', () => {
    expect(SCREENING_SCHEDULE.map(s => `${s.id}:${s.cadenceMonths}`)).toEqual([
      'mammogram:24', 'dexa:24', 'colonoscopy:120', 'pap:36', 'cholesterol:60', 'blood-pressure:12', 'thyroid:60', 'diabetes:36',
    ]);
  });
});

describe('screenings due for Home', () => {
  it('only screenings she logged, overdue or due within 30 days, overdue first', () => {
    const records = parseScreeningRecords({
      mammogram: { lastDone: '2024-12-20' },        // due 20 Dec 2026: in 18 days
      'blood-pressure': { lastDone: '2025-10-01' }, // due 1 Oct 2026: overdue
      pap: { lastDone: '2024-01-10' },              // due Jan 2027: 39 days, not yet
      cholesterol: { lastDone: null },              // never logged: left to the card
    });
    expect(screeningsDueForHome(records, 'menopause', TODAY).map(s => [s.name, s.overdue]))
      .toEqual([['Blood pressure check', true], ['Mammogram', false]]);
  });

  it('the bone density scan only on post-menopause, as on the card', () => {
    const records = parseScreeningRecords({ dexa: { lastDone: '2024-06-01' } });
    expect(screeningsDueForHome(records, 'menopause', TODAY)).toEqual([]);
    expect(screeningsDueForHome(records, 'post-menopause', TODAY)[0]).toMatchObject({ id: 'dexa', name: 'Bone density scan', overdue: true });
  });

  it('no Home reminder for a test no guideline recommends routinely (thyroid); the card keeps it', () => {
    const records = parseScreeningRecords({ thyroid: { lastDone: '2020-01-01' } });
    expect(screeningsDueForHome(records, 'menopause', TODAY)).toEqual([]);
    expect(SCREENING_SCHEDULE.find(s => s.id === 'thyroid')?.basis).toBe('not-routine');
    expect(SCREENING_SCHEDULE.filter(s => s.basis === 'app').map(s => s.id)).toEqual(['dexa', 'cholesterol']);
  });

  it('ignores junk in the stored records', () => {
    expect(parseScreeningRecords(null)).toEqual({});
    expect(parseScreeningRecords([1, 2])).toEqual({});
    expect(parseScreeningRecords({ mammogram: { lastDone: 'soon' }, pap: 'x' })).toEqual({ mammogram: { lastDone: null }, pap: { lastDone: null } });
    expect(screeningsDueForHome(parseScreeningRecords({ mammogram: { lastDone: 'soon' } }), 'menopause', TODAY)).toEqual([]);
  });
});
