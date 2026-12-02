import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PersonalizedInsights from './PersonalizedInsights';
import CycleImpactSection from './CycleImpactSection';
import CycleUpdateSuggestions from './CycleUpdateSuggestions';
import { labLatest, withLabRanges } from '@/hooks/useUserHealthContext';
import { deriveLabFlags } from '@/lib/hormone-reference';
import type { LabSide } from '@/lib/labRange';

// When the report prints the lab's own range or a high / low flag, it decides
// instead of the app's fixed line, and the card says "outside your lab's range".
const lab = (title: string, value: string, unit: string | null, reference_range: string | null = null, status: string | null = null) => ({
  title, value, unit, reference_range, status, date_recorded: '2026-11-20', data_type: 'lab_result',
});

const titles = (data: ReturnType<typeof lab>[], lifeStage?: string) => {
  const { container, unmount } = render(<PersonalizedInsights medicalData={data} lifeStage={lifeStage} />);
  const out = [...container.querySelectorAll('h4')].map(h => h.textContent ?? '');
  unmount();
  return out;
};
const shows = (data: ReturnType<typeof lab>[], title: RegExp, lifeStage?: string) => titles(data, lifeStage).some(t => title.test(t));

describe("PersonalizedInsights: her lab's range wins over the app's line", () => {
  it('ferritin 20 inside the lab range 15-150: no "running low" card (the app line is 30)', () => {
    expect(shows([lab('Ferritin', '20', 'µg/L', '15-150')], /iron stores are running low/)).toBe(false);
    expect(shows([lab('Ferritin', '20', 'µg/L')], /iron stores are running low/)).toBe(true); // no range: app line
  });

  it('ferritin 35 below a lab range of 40-200: the card shows and says so', () => {
    render(<PersonalizedInsights medicalData={[lab('Ferritin', '35', 'µg/L', '40-200')]} />);
    expect(screen.getByText('Your iron stores are running low')).toBeInTheDocument();
    expect(screen.getByText("Outside your lab's range: Ferritin 35 µg/L is below your lab's range (40-200).")).toBeInTheDocument();
  });

  it('a high / low flag with no printed range decides too', () => {
    expect(shows([lab('TSH', '4.2', 'mIU/L', null, 'high')], /Underactive thyroid/)).toBe(true); // app line 4.5
    expect(shows([lab('TSH', '4.2', 'mIU/L', null, 'normal')], /thyroid/i)).toBe(false);
  });

  it('CRP 4 mg/L inside the lab range <5: no inflammation card (app line 3)', () => {
    expect(shows([lab('CRP', '4', 'mg/L', '<5')], /Elevated inflammation/)).toBe(false);
    expect(shows([lab('CRP', '6', 'mg/L', '<5')], /Elevated inflammation/)).toBe(true);
  });

  it('Swiss units and the lab range together: vitamin D 45 nmol/L with range 30-125 is fine; 62 with 75-250 is low', () => {
    expect(shows([lab('Vitamin D', '45', 'nmol/L', '30-125')], /Low vitamin D/)).toBe(false);
    expect(shows([lab('Vitamin D', '62', 'nmol/L', '75-250')], /Low vitamin D/)).toBe(true);
  });

  it('reference wording names the lab range instead of a fixed figure', () => {
    render(<PersonalizedInsights medicalData={[lab('Prolactin', '700', 'mIU/L', '102-496')]} />);
    expect(screen.getByText(/Your prolactin is 700 mIU\/L \(above your lab's range \(102-496\)\)/)).toBeInTheDocument();
  });

  it('CA-125 and anti-TPO follow the assay cut-off the lab printed', () => {
    expect(shows([lab('CA-125', '30', 'U/mL', '<25')], /Raised CA-125/)).toBe(true); // app line 35
    expect(shows([lab('Anti-TPO', '50', 'IU/mL', '<60')], /thyroid antibodies/)).toBe(false); // app line 35
  });

  it('ALT "twice the upper limit" uses the lab upper limit when printed', () => {
    const pill = { title: 'Combined contraceptive pill', value: null, unit: null, reference_range: null, status: null, date_recorded: null, data_type: 'medication' };
    expect(titles([lab('ALT', '60', 'U/L', '<25'), pill as never]).some(t => /liver enzymes while on contraception/.test(t))).toBe(true); // > 2 x 25
    expect(titles([lab('ALT', '60', 'U/L', '<35'), pill as never]).some(t => /liver enzymes while on contraception/.test(t))).toBe(false);
  });
});

describe("hormone cards and the shared context follow the lab's range", () => {
  it('CycleImpactSection: TSH 4.2 above a lab range of 0.3-4.0 counts as high (app line 4.5)', () => {
    // The card needs one cycle hormone to show at all.
    const { unmount } = render(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('TSH', '4.2', 'mIU/L', '0.3-4.0')]} lifeStage="menstrual-cycle" />);
    expect(screen.getByText('Your thyroid appears underactive (hypothyroidism).')).toBeInTheDocument();
    unmount();
    render(<CycleImpactSection labResults={[lab('FSH', '6', 'IU/L'), lab('TSH', '4.2', 'mIU/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.getByText('Your thyroid function looks healthy.')).toBeInTheDocument(); // no range: app line 4.5
  });

  it('CycleUpdateSuggestions: TSH 4.8 inside a lab range of 0.5-5.0 is no thyroid flag', () => {
    const { container } = render(<CycleUpdateSuggestions labResults={[lab('TSH', '4.8', 'mIU/L', '0.5-5.0')]} lifeStage="menstrual-cycle" />);
    expect(container.textContent ?? '').not.toMatch(/thyroid/i);
  });

  it('context flags: prolactin and TSH by the lab range, FSH keeps the app line', () => {
    const withSide = (l: ReturnType<typeof labLatest>, side: LabSide | null) => ({ ...l, labSide: side });
    const labs = {
      tsh: withSide(labLatest('tsh', 'TSH', 4.2, 'mIU/L', null, null), 'high'),
      prolactin: withSide(labLatest('prolactin', 'Prolactin', 26, 'ng/mL', null, null), 'in'),
      fsh: withSide(labLatest('fsh', 'FSH', 12, 'IU/L', null, null), 'in'),
    };
    const flags = withLabRanges(deriveLabFlags(labs), labs);
    expect(flags.tshOutOfRange).toBe(true); // app range 0.4-4.5 would say no
    expect(flags.highProlactin).toBe(false); // app line 23 would say yes
    expect(flags.highFsh).toBe(true); // cycle-day dependent: app line kept
  });
});

describe('PersonalizedInsights: wording fits her life stage', () => {
  const text = (data: ReturnType<typeof lab>[], lifeStage?: string) => {
    const { container, unmount } = render(<PersonalizedInsights medicalData={data} lifeStage={lifeStage} />);
    const t = container.textContent ?? '';
    unmount();
    return t;
  };
  const panel = [lab('25-OH Vitamin D', '38', 'nmol/L', '50-150'), lab('CRP', '7', 'mg/L', '<5', 'H')];

  it('no PMS, cycle or fertility lines after menopause or in pregnancy (live 2026-12-02)', () => {
    for (const stage of ['menopause', 'post-menopause', 'pregnancy', 'postpartum']) {
      const t = text(panel, stage);
      expect(t).toMatch(/Low vitamin D/);
      expect(t).toMatch(/Elevated inflammation markers/);
      expect(t).not.toMatch(/PMS|fertility|irregular cycles/);
    }
  });

  it('menopause without a calcium result: the vitamin D card carries the EEK 75 nmol/L line', () => {
    expect(text(panel, 'menopause')).toMatch(/75 nmol\/L/);
    expect(text(panel, 'pregnancy')).not.toMatch(/75 nmol\/L/);
  });

  it('women with periods keep the cycle wording', () => {
    expect(text(panel, 'menstrual-cycle')).toMatch(/PMS symptoms, irregular cycles, and reduced fertility/);
    expect(text(panel)).toMatch(/worsen PMS/);
  });
});
