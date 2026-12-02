import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { render } from '@testing-library/react';
import PersonalizedInsights from '@/components/dashboard/PersonalizedInsights';
import CycleImpactSection from '@/components/dashboard/CycleImpactSection';
import CycleUpdateSuggestions from '@/components/dashboard/CycleUpdateSuggestions';
import { deriveLabFlags, PROLACTIN_HIGH_NG_ML as CTX_PRL, TESTOSTERONE_TOTAL_HIGH_NG_DL as CTX_T } from './hormone-reference';
import { labLatest } from '@/hooks/useUserHealthContext';
import * as thresholds from './labThresholds';
import { AMH_LOW_NG_ML, PROLACTIN_HIGH_NG_ML, TESTOSTERONE_HIGH_NG_DL } from './labThresholds';

// Research round 23: prolactin, testosterone and AMH had different lines in
// different cards. One value each now, and every card gives the same answer
// for the same result. Round 24: testosterone 2.0 nmol/L (58 ng/dL, Haring
// 2012), no fixed AMH "high" line, prolactin never "urgent".
const lab = (title: string, value: string, unit: string, status: string | null = null) => ({
  title, value, unit, reference_range: null, status, date_recorded: '2026-11-20', data_type: 'lab_result',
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
    expect(TESTOSTERONE_HIGH_NG_DL).toBe(58);
    expect(AMH_LOW_NG_ML).toBe(1.1);
    expect('AMH_HIGH_NG_ML' in thresholds).toBe(false);
    expect('PROLACTIN_VERY_HIGH_NG_ML' in thresholds).toBe(false);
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

  it('testosterone 55 ng/dL is not raised anywhere; 60 ng/dL (about 2.1 nmol/L) is raised everywhere (was 70)', () => {
    const glucose = lab('Glucose', '6.0', 'mmol/L');
    expect(text(<PersonalizedInsights medicalData={[glucose, lab('Testosterone', '55', 'ng/dL')]} />)).not.toMatch(/glucose \+ testosterone/);
    expect(text(<PersonalizedInsights medicalData={[glucose, lab('Testosterone', '60', 'ng/dL')]} />)).toMatch(/glucose \+ testosterone/);
    expect(text(<PersonalizedInsights medicalData={[glucose, lab('Testosterone', '60', 'ng/dL')]} />)).toMatch(/2\.0 nmol\/L.*Haring 2012/);
    const pcos = (t: string) => [lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('Testosterone', t, 'ng/dL')];
    expect(text(<PersonalizedInsights medicalData={pcos('60')} />)).toMatch(/Combined with elevated testosterone/);
    expect(text(<PersonalizedInsights medicalData={pcos('55')} />)).not.toMatch(/Combined with elevated testosterone/);
    const cyc = (t: string) => text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('Testosterone', t, 'ng/dL')]} lifeStage="menstrual-cycle" />);
    expect(cyc('60')).toMatch(/testosterone is higher than typical/);
    expect(cyc('55')).not.toMatch(/testosterone is higher than typical/);
    expect(deriveLabFlags({ testosterone_total: labLatest('testosterone_total', 'Testosterone', 60, 'ng/dL', null, null) }).highTestosterone).toBe(true);
    expect(deriveLabFlags({ testosterone_total: labLatest('testosterone_total', 'Testosterone', 55, 'ng/dL', null, null) }).highTestosterone).toBe(false);
  });

  it('testosterone 2.1 nmol/L is raised, 1.9 nmol/L is not (SI converted first)', () => {
    const cyc = (t: string) => text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('Testosterone', t, 'nmol/L')]} lifeStage="menstrual-cycle" />);
    expect(cyc('2.1')).toMatch(/testosterone is higher than typical/);
    expect(cyc('1.9')).not.toMatch(/testosterone is higher than typical/);
  });

  it('AMH 1.05 ng/mL is low in the insight, the cycle card and the suggestion (the last two used 1.0)', () => {
    expect(text(<PersonalizedInsights medicalData={[lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).toMatch(/Low AMH/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).toMatch(/Your AMH is low/);
    expect(text(<CycleUpdateSuggestions labResults={[lab('AMH', '1.05', 'ng/mL')]} lifeStage="conception" />)).toMatch(/lower egg reserve/);
  });

  it('AMH 12 ng/mL with no lab flag is never called high or PCOS-like (no fixed line, 2023 PCOS guideline)', () => {
    const pcos = [lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('AMH', '12', 'ng/mL')];
    expect(text(<PersonalizedInsights medicalData={pcos} />)).not.toMatch(/AMH of .* as high/);
    const cyc = text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('AMH', '12', 'ng/mL')]} lifeStage="conception" />);
    expect(cyc).not.toMatch(/AMH as high|AMH is elevated|PCOS/);
  });

  it('AMH flagged high by her lab: both cards mention it', () => {
    const pcos = [lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('AMH', '4', 'ng/mL', 'high')];
    expect(text(<PersonalizedInsights medicalData={pcos} />)).toMatch(/Your lab flags your AMH of .* as high.*2023 guideline/);
    expect(text(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('AMH', '4', 'ng/mL', 'high')]} lifeStage="conception" />)).toMatch(/Your lab flags your AMH as high/);
  });
});

describe('prolactin is never "urgent"', () => {
  it('300 ng/mL: attention wording, names the guideline\'s 250 line, no urgent', () => {
    const t = text(<PersonalizedInsights medicalData={[lab('Prolactin', '300', 'ng/mL')]} />);
    expect(t).toMatch(/Elevated prolactin/);
    expect(t).toMatch(/above about 250 ng\/mL/);
    expect(t).not.toMatch(/urgent/i);
    const code = readFileSync('src/components/dashboard/PersonalizedInsights.tsx', 'utf8');
    const block = code.slice(code.indexOf('PROLACTIN + HAIR'), code.indexOf('LIVER ENZYMES'));
    expect(block).not.toMatch(/urgent/);
  });
});
