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
    render(<PersonalizedInsights medicalData={[lab('Glucose', '5.8', 'mmol/L'), lab('Testosterone', '60', 'ng/dL')]} />);
    expect(screen.getByText(/Elevated glucose \+ testosterone/)).toBeInTheDocument();
  });

  it('HOMA-IR from mmol/L glucose is not 18 times too small', () => {
    render(<PersonalizedInsights medicalData={[lab('Fasting Insulin', '12', 'mU/L'), lab('Fasting Glucose', '5.0', 'mmol/L')]} />);
    expect(screen.getByText(/HOMA-IR 2\.7/)).toBeInTheDocument();
  });
});
