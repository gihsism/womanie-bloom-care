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

describe('citation audit 2026-12-10', () => {
  it('methods table uses the NHS typical-use figures (NFP 76%, diaphragm or cap not known)', () => {
    const m = (name: string) => METHODS.find(x => x.name === name)!;
    expect(m('Natural family planning').typical).toBe('76%');
    expect(m('Diaphragm or cap').typical).toBe('Not known');
    expect(m('Diaphragm or cap').note).toMatch(/92 to 96%/);
    expect(JSON.stringify(METHODS)).not.toMatch(/76 to 88%|71 to 88%/);
  });
  it('first period age follows the NHS range (8 to 17, about 12 on average)', () => {
    const t = JSON.stringify(GUIDES.find(g => g.id === 'first-periods-normal'));
    expect(t).toContain('between 8 and 17');
    expect(t).not.toContain('between 10 and 16');
  });
  it('see a doctor if periods have not started by 15, or by 13 with no other signs of puberty (NHS, ACOG)', () => {
    const g = GUIDES.find(x => x.id === 'first-periods-normal')!;
    expect(g.seeDoctor).toMatch(/not started by 15, or by 13 if there are no other signs of puberty such as breast development/);
    expect(g.seeDoctor).not.toMatch(/by 16/);
  });
  it('hot flushes: cooling and avoiding triggers are not presented as proven to reduce flushes (Menopause Society 2023)', () => {
    const t = JSON.stringify(GUIDES.find(x => x.id === 'menopause-non-hormonal'));
    expect(t).not.toMatch(/help many women/);
    expect(t).toMatch(/studies have not shown that cooling makes flushes less frequent/);
    expect(t).toMatch(/studies have not shown that it reduces hot flushes/);
    expect(t).not.toMatch(/Stopping smoking and a healthy weight can make hot flushes less frequent/);
  });
});

describe('guideline audit 2026-12-19', () => {
  it('cites NICE NG23 at its current edition (last updated April 2026)', () => {
    const g = GUIDES.find(x => x.id === 'menopause-non-hormonal')!;
    expect(g.source).toContain('NG23 (Menopause, updated 2026)');
    expect(g.source).not.toContain('2024');
  });
});
