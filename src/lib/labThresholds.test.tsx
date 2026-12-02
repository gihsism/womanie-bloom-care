import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import PersonalizedInsights from '@/components/dashboard/PersonalizedInsights';
import CycleImpactSection from '@/components/dashboard/CycleImpactSection';
import CycleUpdateSuggestions from '@/components/dashboard/CycleUpdateSuggestions';
import { deriveLabFlags, PROLACTIN_HIGH_NG_ML as CTX_PRL, TESTOSTERONE_TOTAL_HIGH_NG_DL as CTX_T } from './hormone-reference';
import { labLatest } from '@/hooks/useUserHealthContext';
import { AMH_HIGH_NG_ML, AMH_LOW_NG_ML, PROLACTIN_HIGH_NG_ML, TESTOSTERONE_HIGH_NG_DL } from './labThresholds';

// Research round 23: prolactin, testosterone and AMH had different lines in
// different cards. One value each now, and every card gives the same answer
// for the same result.
const lab = (title: string, value: string, unit: string) => ({
  title, value, unit, reference_range: null, status: null, date_recorded: '2026-11-20', data_type: 'lab_result',
});
const text = (el: JSX.Element) => {
  const { container, unmount } = render(el);
  const t = container.textContent ?? '';
  unmount();
  return t;
};

describe('one line per marker', () => {
  it('the values, and the context uses the same ones', () => {
    expect(PROLACTIN_HIGH_NG_ML).toBe(25);
    expect(TESTOSTERONE_HIGH_NG_DL).toBe(70);
    expect(AMH_LOW_NG_ML).toBe(1.1);
    expect(AMH_HIGH_NG_ML).toBe(5);
    expect(CTX_PRL).toBe(PROLACTIN_HIGH_NG_ML);
    expect(CTX_T).toBe(TESTOSTERONE_HIGH_NG_DL);
  });

  it('no card keeps its own number for these markers', () => {
    const files = ['src/components/dashboard/PersonalizedInsights.tsx', 'src/components/dashboard/CycleImpactSection.tsx', 'src/components/dashboard/CycleUpdateSuggestions.tsx', 'src/lib/hormone-reference.ts'];
    for (const f of files) {
      const code = readFileSync(f, 'utf8');
      expect(code, f).not.toMatch(/(prolactin|testosterone|amh)(\.conv|\.value)?\s*[<>]=?\s*\d/i);
      expect(code, f).not.toMatch(/(?:hi|lo)\((?:prolactin|testosterone|amh), \d/);
      expect(code, f).not.toMatch(/Is(?:High|Low)By\((?:prolactin|testosterone|amh)\.side, [^,]+, \d/i);
    }
  });
});

describe('every card gives the same answer', () => {
  it('prolactin 27 ng/mL: raised in the insight, the cycle card and the context (was 29 / 25 / 23)', () => {
    expect(text(<PersonalizedInsights medicalData={[lab('Prolactin', '27', 'ng/mL')]} />)).toMatch(/Elevated prolactin/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('Prolactin', '27', 'ng/mL')]} lifeStage="menstrual-cycle" />)).toMatch(/Your prolactin is elevated/);
    expect(deriveLabFlags({ prolactin: labLatest('prolactin', 'Prolactin', 27, 'ng/mL', null, null) }).highProlactin).toBe(true);
  });

  it('prolactin 24 ng/mL: raised nowhere', () => {
    expect(text(<PersonalizedInsights medicalData={[lab('Prolactin', '24', 'ng/mL')]} />)).not.toMatch(/Elevated prolactin/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('Prolactin', '24', 'ng/mL')]} lifeStage="menstrual-cycle" />)).not.toMatch(/prolactin is elevated/);
    expect(deriveLabFlags({ prolactin: labLatest('prolactin', 'Prolactin', 24, 'ng/mL', null, null) }).highProlactin).toBe(false);
  });

  it('testosterone 60 ng/dL is not raised anywhere (the glucose + testosterone insight used 50); 75 is raised everywhere (the PCOS text used 86)', () => {
    const glucose = lab('Glucose', '6.0', 'mmol/L');
    expect(text(<PersonalizedInsights medicalData={[glucose, lab('Testosterone', '60', 'ng/dL')]} />)).not.toMatch(/glucose \+ testosterone/);
    expect(text(<PersonalizedInsights medicalData={[glucose, lab('Testosterone', '75', 'ng/dL')]} />)).toMatch(/glucose \+ testosterone/);
    const pcos = [lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('Testosterone', '75', 'ng/dL')];
    expect(text(<PersonalizedInsights medicalData={pcos} />)).toMatch(/Combined with elevated testosterone/);
    expect(deriveLabFlags({ testosterone_total: labLatest('testosterone_total', 'Testosterone', 75, 'ng/dL', null, null) }).highTestosterone).toBe(true);
    expect(deriveLabFlags({ testosterone_total: labLatest('testosterone_total', 'Testosterone', 60, 'ng/dL', null, null) }).highTestosterone).toBe(false);
  });

  it('AMH 1.05 ng/mL is low in the insight, the cycle card and the suggestion (the last two used 1.0)', () => {
    expect(text(<PersonalizedInsights medicalData={[lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).toMatch(/Low AMH/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).not.toMatch(/AMH is in a healthy range/);
    expect(text(<CycleUpdateSuggestions labResults={[lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).toMatch(/lower egg reserve/);
  });

  it('AMH 4 ng/mL is not "high" in the PCOS text (was 3.5) nor the cycle card', () => {
    const pcos = [lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('AMH', '4', 'ng/mL')];
    expect(text(<PersonalizedInsights medicalData={pcos} />)).not.toMatch(/is also elevated/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('AMH', '4', 'ng/mL')]} lifeStage="conception" />)).not.toMatch(/Your AMH is elevated/);
  });
});
