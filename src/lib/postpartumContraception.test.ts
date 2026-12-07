import { describe, expect, it } from 'vitest';
import { lamWorks, methodRows, weeksSince } from './postpartumContraception';

describe('postpartumContraception', () => {
  it('LAM only while all three conditions hold', () => {
    expect(lamWorks({ exclusive: true, noPeriods: true }, 10)).toBe(true);
    expect(lamWorks({ exclusive: true, noPeriods: true }, 26)).toBe(false);
    expect(lamWorks({ exclusive: false, noPeriods: true }, 10)).toBe(false);
    expect(lamWorks({ exclusive: true, noPeriods: false }, 10)).toBe(false);
    expect(lamWorks({ exclusive: true, noPeriods: true }, null)).toBe(false);
  });
  it('combined methods: 6 weeks while breastfeeding, 3 weeks otherwise; coil from 4 weeks', () => {
    const at = (w: number | null, bf: boolean, name: string) => methodRows(w, bf).find(r => r.name.startsWith(name))!;
    expect(at(4, true, 'Combined').when).toBe('From week 6');
    expect(at(4, false, 'Combined').when).toBe('Now');
    expect(at(2, true, 'Coil').when).toBe('From week 4');
    expect(at(5, true, 'Coil').ready).toBe(true);
    expect(at(0, true, 'Implant').when).toBe('From the birth');
    expect(at(null, true, 'Combined').ready).toBeNull();
  });
  it('weeks since the birth', () => {
    expect(weeksSince('2026-11-01', new Date(2026, 11, 7))).toBe(5);
    expect(weeksSince(null)).toBeNull();
    expect(weeksSince('2027-01-01', new Date(2026, 11, 7))).toBeNull();
  });
});
