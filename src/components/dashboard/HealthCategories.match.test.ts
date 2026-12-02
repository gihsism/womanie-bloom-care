import { describe, expect, it } from 'vitest';
import { titleHasTest } from './HealthCategories';

describe('titleHasTest (which category a result belongs to)', () => {
  it('short test names must be a word of their own', () => {
    expect(titleHasTest('Fasting Glucose', 'ast')).toBe(false); // live 2026-12-02: counted as liver
    expect(titleHasTest('Overall health score', 'alt')).toBe(false);
    expect(titleHasTest('MCHC', 'mch')).toBe(false);
    expect(titleHasTest('Banana allergy IgE', 'ana')).toBe(false);
  });

  it('still finds the real short names, as labs print them', () => {
    expect(titleHasTest('AST (GOT)', 'ast')).toBe(true);
    expect(titleHasTest('ALT/GPT', 'alt')).toBe(true);
    expect(titleHasTest('MCH', 'mch')).toBe(true);
    expect(titleHasTest('LH', 'lh')).toBe(true);
    expect(titleHasTest('hs-CRP', 'crp')).toBe(true);
    expect(titleHasTest('C-Reactive Protein (CRP)', 'crp')).toBe(true);
    expect(titleHasTest('Free T4', 't4')).toBe(true);
    expect(titleHasTest('fT4', 'ft4')).toBe(true);
  });

  it('longer names match anywhere in the title', () => {
    expect(titleHasTest('Ferritin (serum)', 'ferritin')).toBe(true);
    expect(titleHasTest('Fasting Glucose', 'glucose')).toBe(true);
    expect(titleHasTest('25-OH Vitamin D3', 'vitamin d')).toBe(true);
  });
});
