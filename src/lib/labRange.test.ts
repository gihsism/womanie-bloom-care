import { describe, it, expect } from 'vitest';
import { isHighBy, isLowBy, labRangeWords, labSide } from './labRange';

const row = (value: string, reference_range: string | null, status: string | null = null, unit = 'µg/L') =>
  ({ title: 'Ferritin', value, unit, reference_range, status });

describe("her lab's own verdict", () => {
  it('from the printed range: low / in / high, in the lab unit as printed', () => {
    expect(labSide(row('12', '15-150'))).toBe('low');
    expect(labSide(row('20', '15-150'))).toBe('in');
    expect(labSide(row('15', '15-150'))).toBe('in');
    expect(labSide(row('160', '15 - 150'))).toBe('high');
    expect(labSide(row('62', '50-125', null, 'nmol/L'))).toBe('in');
  });

  it('one-sided ranges', () => {
    expect(labSide(row('4', '<5', null, 'mg/L'))).toBe('in');
    expect(labSide(row('7', '<5', null, 'mg/L'))).toBe('high');
    expect(labSide(row('30', '>35', null, 'nmol/L'))).toBe('low');
  });

  it('the printed range wins over the status word', () => {
    expect(labSide(row('20', '15-150', 'low'))).toBe('in');
  });

  it('no range: a direction flag (high / low / H / L), nothing else', () => {
    expect(labSide(row('4.2', null, 'high'))).toBe('high');
    expect(labSide(row('4.2', '', 'H'))).toBe('high');
    expect(labSide(row('9', null, 'L'))).toBe('low');
    expect(labSide(row('9', null, 'decreased'))).toBe('low');
    expect(labSide(row('9', null, 'abnormal'))).toBeNull(); // no direction
    expect(labSide(row('9', null, 'normal'))).toBeNull(); // may be the analyser's own judgement
    expect(labSide(row('9', null, null))).toBeNull();
    expect(labSide(row('n/a', '15-150'))).toBeNull();
  });

  it("the lab's verdict replaces the app's line; without one the line decides", () => {
    expect(isLowBy('in', 20, 30)).toBe(false); // ferritin 20 inside 15-150: not low
    expect(isLowBy('low', 35, 30)).toBe(true); // ferritin 35 below a 40-200 range: low
    expect(isLowBy(null, 20, 30)).toBe(true);
    expect(isHighBy('in', 4, 3)).toBe(false); // CRP 4 inside <5
    expect(isHighBy('high', 4.2, 4.5)).toBe(true); // TSH flagged high by the lab
    expect(isHighBy(null, 4.2, 4.5)).toBe(false);
  });

  it('wording for the sentence', () => {
    expect(labRangeWords('low', '15-150')).toBe("below your lab's range (15-150)");
    expect(labRangeWords('high', null)).toBe("above your lab's range");
    expect(labRangeWords('in', '15-150')).toBe('');
    expect(labRangeWords(null, '15-150')).toBe('');
  });
});
