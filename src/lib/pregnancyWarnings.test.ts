import { describe, expect, it } from 'vitest';
import { CALL_NOW, SAME_DAY, cleanPhone, whoToCall } from './pregnancyWarnings';

describe('pregnancyWarnings', () => {
  it('lists the NHS urgent signs', () => {
    expect(CALL_NOW.map(s => s.id)).toEqual(['bleeding', 'movements', 'fluid', 'pre-eclampsia', 'pain', 'fever', 'breath']);
    expect(SAME_DAY.map(s => s.id)).toEqual(['itching', 'vomiting']);
  });
  it('who to call depends on the week', () => {
    expect(whoToCall(8)).toContain('gynaecologist');
    expect(whoToCall(30)).toContain('maternity unit');
    expect(whoToCall(null)).toContain('maternity unit');
  });
  it('accepts Swiss phone numbers only', () => {
    expect(cleanPhone('044 123 45 67')).toBe('044 123 45 67');
    expect(cleanPhone('+41 44 123 45 67')).toBe('+41 44 123 45 67');
    expect(cleanPhone('call me')).toBeNull();
    expect(cleanPhone('123')).toBeNull();
  });
});
