import { describe, it, expect } from 'vitest';
import { greetingFor } from './greeting';

describe('greetingFor', () => {
  it('says hello, not good morning or evening, at night (22:00-04:59)', () => {
    for (const h of [22, 23, 0, 3, 4]) expect(greetingFor(h)).toBe('Hello');
  });
  it('morning from 5, afternoon from 12, evening from 18', () => {
    expect(greetingFor(5)).toBe('Good morning');
    expect(greetingFor(11)).toBe('Good morning');
    expect(greetingFor(12)).toBe('Good afternoon');
    expect(greetingFor(17)).toBe('Good afternoon');
    expect(greetingFor(18)).toBe('Good evening');
    expect(greetingFor(21)).toBe('Good evening');
  });
});
