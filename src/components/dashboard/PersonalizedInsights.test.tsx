import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PersonalizedInsights from './PersonalizedInsights';

const lab = (title: string, value: string, unit: string | null) => ({
  title, value, unit, reference_range: null, status: null, date_recorded: '2026-11-01', data_type: 'lab_result',
});

describe('PersonalizedInsights: blood sugar in Swiss units', () => {
  it('a Swiss fasting glucose in mmol/L with HbA1c in mmol/mol shows the blood-sugar insight', () => {
    render(<PersonalizedInsights medicalData={[lab('Fasting Glucose', '6.1', 'mmol/L'), lab('HbA1c', '42', 'mmol/mol')]} />);
    expect(screen.getByText('Both blood sugar markers are elevated')).toBeInTheDocument();
    expect(screen.getByText(/Your HbA1c \(42 mmol\/mol, 6\.0%\) and fasting glucose \(6\.1 mmol\/L\) are both above normal/)).toBeInTheDocument();
  });

  it('a normal Swiss glucose does not', () => {
    const { container } = render(<PersonalizedInsights medicalData={[lab('Fasting Glucose', '5.4', 'mmol/L'), lab('HbA1c', '42', 'mmol/mol')]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('an HbA1c of 36 mmol/mol (5.4%) is no longer read as 36%', () => {
    const { container } = render(<PersonalizedInsights medicalData={[lab('Fasting Glucose', '6.1', 'mmol/L'), lab('HbA1c', '36', 'mmol/mol')]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('US units work as before', () => {
    render(<PersonalizedInsights medicalData={[lab('Glucose', '108', 'mg/dL'), lab('HbA1c', '5.9', '%')]} />);
    expect(screen.getByText(/Your HbA1c \(5\.9%\) and fasting glucose \(108 mg\/dL\)/)).toBeInTheDocument();
  });

  it('glucose in mmol/L with high testosterone shows the PCOS pattern', () => {
    render(<PersonalizedInsights medicalData={[lab('Glucose', '5.8', 'mmol/L'), lab('Testosterone', '80', 'ng/dL')]} />);
    expect(screen.getByText(/Elevated glucose \+ testosterone/)).toBeInTheDocument();
  });

  it('HOMA-IR from mmol/L glucose is not 18 times too small', () => {
    render(<PersonalizedInsights medicalData={[lab('Fasting Insulin', '12', 'mU/L'), lab('Fasting Glucose', '5.0', 'mmol/L')]} />);
    expect(screen.getByText(/HOMA-IR 2\.7/)).toBeInTheDocument();
  });
});

// Every insight that compares a number, fed the result the way a Swiss lab
// reports it: a value past the line shows the insight, one inside does not
// (labUnits.ts converts before comparing).
describe('PersonalizedInsights: every threshold in Swiss units', () => {
  const titles = (data: ReturnType<typeof lab>[], lifeStage?: string) => {
    const { container, unmount } = render(<PersonalizedInsights medicalData={data} lifeStage={lifeStage} />);
    const out = [...container.querySelectorAll('h4')].map(h => h.textContent ?? '');
    unmount();
    return out;
  };
  const shows = (data: ReturnType<typeof lab>[], title: RegExp, lifeStage?: string) =>
    titles(data, lifeStage).some(t => title.test(t));

  it('hemoglobin g/L: anaemia with low ferritin from below 120 g/L', () => {
    expect(shows([lab('Ferritin', '12', 'µg/L'), lab('Hemoglobin', '112', 'g/L')], /Low iron & anemia/)).toBe(true);
    expect(shows([lab('Ferritin', '12', 'µg/L'), lab('Hemoglobin', '128', 'g/L')], /iron stores are running low/)).toBe(true);
    expect(shows([lab('Ferritin', '12', 'µg/L'), lab('Hemoglobin', '128', 'g/L')], /anemia/)).toBe(false);
  });

  it('vitamin D nmol/L: low below 50 nmol/L (20 ng/mL), her value in her unit', () => {
    render(<PersonalizedInsights medicalData={[lab('25-OH Vitamin D', '38', 'nmol/L')]} />);
    expect(screen.getByText(/Your vitamin D \(38 nmol\/L\) is below 50 nmol\/L \(20 ng\/mL\)/)).toBeInTheDocument();
  });

  it('vitamin D: 62 nmol/L is enough (before, nmol/L was read as ng/mL and the line was 30 ng/mL)', () => {
    expect(shows([lab('Vitamin D', '62', 'nmol/L')], /Low vitamin D/)).toBe(false);
    expect(shows([lab('Vitamin D', '24', 'ng/mL')], /Low vitamin D/)).toBe(false);
    expect(shows([lab('Vitamin D', '18', 'ng/mL')], /Low vitamin D/)).toBe(true);
  });

  it('folate nmol/L and B12 pmol/L when trying to conceive', () => {
    expect(shows([lab('Folate', '9', 'nmol/L')], /Low folate/, 'conception')).toBe(true); // 4.0 ng/mL
    expect(shows([lab('Folate', '14', 'nmol/L')], /Low folate/, 'conception')).toBe(false); // 6.2 ng/mL
    expect(shows([lab('Vitamin B12', '130', 'pmol/L')], /Low B12/, 'conception')).toBe(true); // 176 pg/mL: missed before
    expect(shows([lab('Vitamin B12', '180', 'pmol/L')], /Low B12/, 'conception')).toBe(false); // 244 pg/mL: flagged before
  });

  it('testosterone nmol/L with raised glucose', () => {
    expect(shows([lab('Glucose', '5.8', 'mmol/L'), lab('Testosterone', '2.6', 'nmol/L')], /glucose \+ testosterone/)).toBe(true); // 75 ng/dL
    expect(shows([lab('Glucose', '5.8', 'mmol/L'), lab('Testosterone', '1.2', 'nmol/L')], /glucose \+ testosterone/)).toBe(false);
  });

  it('LDL mmol/L after menopause: from above 3.4 mmol/L (130 mg/dL)', () => {
    expect(shows([lab('LDL Cholesterol', '3.9', 'mmol/L')], /Rising LDL/, 'menopause')).toBe(true);
    expect(shows([lab('LDL Cholesterol', '3.2', 'mmol/L')], /Rising LDL/, 'menopause')).toBe(false);
  });

  it('LDL/HDL ratio is the same in either unit, also when the two are in different units', () => {
    expect(shows([lab('LDL Cholesterol', '4.2', 'mmol/L'), lab('HDL Cholesterol', '1.1', 'mmol/L')], /cholesterol ratio/)).toBe(true);
    expect(shows([lab('LDL Cholesterol', '2.6', 'mmol/L'), lab('HDL Cholesterol', '60', 'mg/dL')], /cholesterol ratio/)).toBe(false);
  });

  it('CRP in mg/dL is converted to mg/L', () => {
    expect(shows([lab('CRP', '0.5', 'mg/dL')], /Elevated inflammation/)).toBe(true);
    expect(shows([lab('CRP', '2', 'mg/L')], /Elevated inflammation/)).toBe(false);
  });

  it('magnesium mmol/L: low below 0.70 mmol/L (1.7 mg/dL); a normal 0.85 was "low" before', () => {
    expect(shows([lab('Magnesium', '0.62', 'mmol/L')], /Low magnesium/)).toBe(true);
    expect(shows([lab('Magnesium', '0.85', 'mmol/L')], /Low magnesium/)).toBe(false);
  });

  it('vitamin D nmol/L + calcium mmol/L (a normal 2.3 mmol/L calcium was "low" before)', () => {
    expect(shows([lab('Vitamin D', '40', 'nmol/L'), lab('Calcium', '2.05', 'mmol/L')], /impairing calcium absorption/)).toBe(true);
    expect(shows([lab('Vitamin D', '40', 'nmol/L'), lab('Calcium', '2.3', 'mmol/L')], /impairing calcium absorption/)).toBe(false);
  });

  it('vitamin D nmol/L + PTH pmol/L', () => {
    expect(shows([lab('Vitamin D', '35', 'nmol/L'), lab('PTH', '8.5', 'pmol/L')], /driving elevated PTH/)).toBe(true); // 80 pg/mL
    expect(shows([lab('Vitamin D', '35', 'nmol/L'), lab('PTH', '5.5', 'pmol/L')], /driving elevated PTH/)).toBe(false); // 52 pg/mL
  });

  it('CTX in ng/L with low P1NP', () => {
    expect(shows([lab('CTX', '650', 'ng/L'), lab('P1NP', '25', 'µg/L')], /Bone markers: breakdown on the high side/)).toBe(true);
    expect(shows([lab('CTX', '350', 'ng/L'), lab('P1NP', '25', 'µg/L')], /Bone markers: breakdown on the high side/)).toBe(false);
  });

  it('AMH pmol/L: low below about 7.9 pmol/L (1.1 ng/mL); a normal 20 pmol/L is not "elevated" for PCOS', () => {
    expect(shows([lab('AMH', '5', 'pmol/L')], /Low AMH/, 'conception')).toBe(true);
    expect(shows([lab('AMH', '12', 'pmol/L')], /Low AMH/, 'conception')).toBe(false);
    render(<PersonalizedInsights medicalData={[lab('LH', '14', 'IU/L'), lab('FSH', '5', 'IU/L'), lab('AMH', '20', 'pmol/L')]} />);
    expect(screen.queryByText(/is also elevated/)).toBeNull(); // 2.8 ng/mL
  });

  it('estradiol pmol/L with high FSH: low below about 180 pmol/L (50 pg/mL)', () => {
    expect(shows([lab('FSH', '40', 'IU/L'), lab('Estradiol', '120', 'pmol/L')], /perimenopause or menopause transition/)).toBe(true);
    expect(shows([lab('FSH', '40', 'IU/L'), lab('Estradiol', '400', 'pmol/L')], /perimenopause or menopause transition/)).toBe(false);
  });

  it('prolactin mIU/L: raised above about 615 mIU/L (29 ng/mL)', () => {
    render(<PersonalizedInsights medicalData={[lab('Prolactin', '850', 'mIU/L')]} />);
    expect(screen.getByText(/Your prolactin is 850 mIU\/L \(many labs use an upper limit of about 25 ng\/mL, about 530 mIU\/L \(Endocrine Society guideline\)\)/)).toBeInTheDocument();
    expect(shows([lab('Prolactin', '400', 'mIU/L')], /Elevated prolactin/)).toBe(false); // read as 400 ng/mL ("urgent") before
  });

  it('ApoB g/L: above 1.0 g/L (100 mg/dL)', () => {
    expect(shows([lab('ApoB', '1.25', 'g/L')], /Elevated ApoB/)).toBe(true);
    expect(shows([lab('ApoB', '0.85', 'g/L')], /Elevated ApoB/)).toBe(false);
  });

  it('Lp(a) in mg/dL: from 50 mg/dL', () => {
    expect(shows([lab('Lp(a)', '62', 'mg/dL')], /High Lp\(a\)/)).toBe(true);
    expect(shows([lab('Lp(a)', '140', 'nmol/L')], /High Lp\(a\)/)).toBe(true);
    expect(shows([lab('Lp(a)', '40', 'mg/dL')], /High Lp\(a\)/)).toBe(false);
  });

  it('liver enzymes in µkat/L (pregnancy, with low platelets)', () => {
    expect(shows([lab('Platelets', '120', 'G/L'), lab('ALT', '0.9', 'µkat/L')], /Low platelets \+ elevated liver enzymes/, 'pregnancy')).toBe(true);
    expect(shows([lab('Platelets', '120', 'G/L'), lab('ALT', '0.4', 'µkat/L')], /Low platelets \+ elevated liver enzymes/, 'pregnancy')).toBe(false);
  });

  it('pregnancy nutrient list: Swiss units, shown in her units', () => {
    render(<PersonalizedInsights lifeStage="pregnancy" medicalData={[lab('Ferritin', '18', 'µg/L'), lab('Vitamin D', '41', 'nmol/L'), lab('Vitamin B12', '200', 'pmol/L')]} />);
    expect(screen.getByText(/2 of your results are on the low side: ferritin 18 µg\/L; vitamin D 41 nmol\/L\./)).toBeInTheDocument();
  });
});
