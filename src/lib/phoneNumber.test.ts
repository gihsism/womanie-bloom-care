import { describe, it, expect } from 'vitest';
import { looksLikePhoneNumber } from './phoneNumber';

describe('looksLikePhoneNumber', () => {
  it('accepts real numbers in common Swiss and international spellings', () => {
    for (const n of ['+41 79 123 45 67', '079 123 45 67', '044/123.45.67', '(044) 123-4567', '112', '144']) {
      expect(looksLikePhoneNumber(n)).toBe(true);
    }
  });
  it('refuses text, emails and too-short input', () => {
    for (const n of ['abc', 'mum@example.com', '12', '', '   ', '079 abc']) {
      expect(looksLikePhoneNumber(n)).toBe(false);
    }
  });
});
