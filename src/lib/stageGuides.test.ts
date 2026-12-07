import { describe, expect, it } from 'vitest';
import { GUIDES, METHODS, guidesFor } from './stageGuides';

describe('stageGuides', () => {
  it('each guide has a source, sections and known stages', () => {
    const stages = ['pre-menstrual', 'menstrual-cycle', 'conception', 'contraception', 'ivf', 'pregnancy', 'postpartum', 'menopause', 'post-menopause'];
    for (const g of GUIDES) {
      expect(g.source.length).toBeGreaterThan(10);
      expect(g.sections.every(s => s.points.length > 0)).toBe(true);
      expect(g.stages.every(s => stages.includes(s))).toBe(true);
    }
    expect(new Set(GUIDES.map(g => g.id)).size).toBe(GUIDES.length);
  });
  it('places the answers where the coverage audit found the gaps', () => {
    expect(guidesFor('contraception').map(g => g.id)).toEqual(['emergency-contraception']);
    expect(guidesFor('menstrual-cycle').map(g => g.id)).toEqual(['emergency-contraception']);
    expect(guidesFor('conception')).toEqual([]);
    expect(guidesFor('menopause').map(g => g.id)).toEqual(['menopause-non-hormonal', 'vaginal-pelvic']);
    expect(guidesFor('pre-menstrual').map(g => g.id)).toEqual(['first-periods-normal']);
  });
  it('emergency contraception names the Swiss pharmacy route and both time limits', () => {
    const t = JSON.stringify(GUIDES.find(g => g.id === 'emergency-contraception'));
    expect(t).toContain('without a prescription');
    expect(t).toContain('72 hours');
    expect(t).toContain('120 hours');
    expect(t).toContain('5 days');
  });
  it('no brand names in the texts', () => {
    expect(JSON.stringify(GUIDES)).not.toMatch(/NorLevo|ellaOne|Mirena|Veoza|Premarin/i);
  });
  it('methods table: only condoms mention infection protection', () => {
    expect(METHODS.filter(m => /sexually transmitted/.test(m.note ?? '')).map(m => m.name)).toEqual(['Condom', 'Internal (female) condom']);
  });
});
