import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CycleImpactSection from './CycleImpactSection';
import CycleUpdateSuggestions from './CycleUpdateSuggestions';
import DocumentCycleAlert from './DocumentCycleAlert';
import { labLatest } from '@/hooks/useUserHealthContext';
import { deriveLabFlags } from '@/lib/hormone-reference';

// The hormone cards outside the lab insights, fed results the way a Swiss
// lab reports them (nmol/L, pmol/L, mIU/L): the same decision as the
// conventional value, and her own value and unit in the sentence.
const lab = (title: string, value: string, unit: string | null) => ({
  title, value, unit, reference_range: null, status: null, date_recorded: '2026-11-20', data_type: 'lab_result',
});

describe('CycleImpactSection: Swiss hormone units', () => {
  it('progesterone 32 nmol/L (10 ng/mL is the line) reads as "ovulation has occurred", shown as 32 nmol/L', () => {
    render(<CycleImpactSection labResults={[lab('Progesterone', '38', 'nmol/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.getByText(/strongly suggests ovulation has occurred/)).toBeInTheDocument();
    expect(screen.getByText(/38/)).toBeInTheDocument();
  });

  it('progesterone 3 nmol/L (0.9 ng/mL) is not "mildly elevated" (it was read as 3 ng/mL)', () => {
    render(<CycleImpactSection labResults={[lab('Progesterone', '3', 'nmol/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.queryByText(/mildly elevated/)).toBeNull();
  });

  it('estradiol 400 pmol/L (109 pg/mL) is not "low" nor "high"; 1000 pmol/L (272 pg/mL) is high', () => {
    const { unmount } = render(<CycleImpactSection labResults={[lab('Estradiol', '400', 'pmol/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.queryByText(/Your estrogen is (low|high)/)).toBeNull();
    unmount();
    render(<CycleImpactSection labResults={[lab('Estradiol', '1000', 'pmol/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.getByText(/Your estrogen is high/)).toBeInTheDocument();
  });

  it('AMH 20 pmol/L (2.8 ng/mL) is not "high"; prolactin 400 mIU/L (19 ng/mL) is not raised', () => {
    render(<CycleImpactSection labResults={[lab('AMH', '20', 'pmol/L'), lab('Prolactin', '400', 'mIU/L'), lab('FSH', '6', 'IU/L')]} lifeStage="menstrual-cycle" />);
    expect(screen.queryByText(/AMH is elevated|AMH as high/)).toBeNull();
    expect(screen.getByText(/Your AMH is not in the low range/)).toBeInTheDocument();
    expect(screen.queryByText(/Your prolactin is elevated/)).toBeNull();
  });
});

describe('CycleUpdateSuggestions: Swiss hormone units', () => {
  it('progesterone in nmol/L confirms ovulation with her value and unit', () => {
    render(<CycleUpdateSuggestions labResults={[lab('Progesterone', '30', 'nmol/L')]} lifeStage="conception" />);
    expect(screen.getByText(/Your progesterone level \(30 nmol\/L\) confirms that ovulation occurred/)).toBeInTheDocument();
  });

  it('progesterone 12 nmol/L (3.8 ng/mL) does not confirm ovulation here (line 5 ng/mL)', () => {
    const { container } = render(<CycleUpdateSuggestions labResults={[lab('Progesterone', '12', 'nmol/L')]} lifeStage="conception" />);
    expect(container.textContent ?? '').not.toMatch(/confirms that ovulation occurred/);
  });

  it('AMH in pmol/L: 5 pmol/L is low, 20 pmol/L is not (it was read as 20 ng/mL)', () => {
    const { unmount } = render(<CycleUpdateSuggestions labResults={[lab('AMH', '5', 'pmol/L')]} lifeStage="conception" />);
    expect(screen.getByText(/Your AMH \(5 pmol\/L\) indicates a lower egg reserve/)).toBeInTheDocument();
    unmount();
    const { container } = render(<CycleUpdateSuggestions labResults={[lab('AMH', '20', 'pmol/L')]} lifeStage="conception" />);
    expect(container.textContent ?? '').not.toMatch(/lower egg reserve/);
  });
});

describe('DocumentCycleAlert: Swiss hormone units', () => {
  it('progesterone 20 nmol/L (6.3 ng/mL) no longer claims "ovulation confirmed" (line 10 ng/mL)', () => {
    const { container } = render(<DocumentCycleAlert medicalData={[lab('Progesterone', '20', 'nmol/L')]} lifeStage="conception" onSwitchMode={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('progesterone 40 nmol/L does, in her unit', () => {
    render(<DocumentCycleAlert medicalData={[lab('Progesterone', '40', 'nmol/L')]} lifeStage="conception" onSwitchMode={vi.fn()} />);
    expect(screen.getByText(/Your progesterone level \(40 nmol\/L\) confirms/)).toBeInTheDocument();
  });

  it('high FSH with estradiol in pmol/L: 70 pmol/L (19 pg/mL) is low, 300 pmol/L (82 pg/mL) is not', () => {
    const { unmount } = render(<DocumentCycleAlert medicalData={[lab('FSH', '45', 'IU/L'), lab('Estradiol', '70', 'pmol/L')]} lifeStage="menstrual-cycle" onSwitchMode={vi.fn()} />);
    expect(screen.getByText(/Your FSH \(45 IU\/L\) is elevated and estradiol \(70 pmol\/L\) is low/)).toBeInTheDocument();
    unmount();
    const { container } = render(<DocumentCycleAlert medicalData={[lab('FSH', '45', 'IU/L'), lab('Estradiol', '300', 'pmol/L')]} lifeStage="menstrual-cycle" onSwitchMode={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('health context (AMH by age, prolactin and testosterone flags, the AI assistant)', () => {
  it('keeps conventional units, converting Swiss ones and remembering what the lab reported', () => {
    expect(labLatest('amh', 'AMH', 20, 'pmol/L', null, null)).toMatchObject({ value: 2.8, unit: 'ng/mL', reported: { value: 20, unit: 'pmol/L' } });
    expect(labLatest('prolactin', 'Prolactin', 636, 'mIU/L', null, null)).toMatchObject({ value: 30, unit: 'ng/mL' });
    expect(labLatest('testosterone_total', 'Testosterone', 1.5, 'nmol/L', null, null).value).toBeCloseTo(43.3, 1);
    expect(labLatest('fsh', 'FSH', 8, 'IU/L', null, null)).toEqual({ key: 'fsh', title: 'FSH', value: 8, unit: 'IU/L', status: null, dateRecorded: null });
    expect(labLatest('amh', 'AMH', 2.1, 'ng/mL', null, null).reported).toBeUndefined();
  });

  it('a normal Swiss prolactin and testosterone no longer raise the flags', () => {
    const flags = deriveLabFlags({
      prolactin: labLatest('prolactin', 'Prolactin', 300, 'mIU/L', null, null),
      testosterone_total: labLatest('testosterone_total', 'Testosterone', 1.2, 'nmol/L', null, null),
    });
    expect(flags.highProlactin).toBe(false);
    expect(flags.highTestosterone).toBe(false);
  });
});
