import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import TestComparisonTable from './TestComparisonTable';

let n = 0;
const lab = (title: string, value: string, date: string, unit = 'µg/L', o: Record<string, unknown> = {}) => ({
  id: `r${n++}`, title, value, unit, reference_range: null, status: 'normal', date_recorded: date, data_type: 'lab_result', document_id: `d-${date}`, ...o,
});
const rowOf = (name: string) => screen.getByText(new RegExp(`^${name}$`, 'i')).closest('tr') as HTMLElement;

describe('Test Comparison Over Time (Records -> More about your results)', () => {
  it('each value shows its own date (tests taken on different days do not share one date header)', () => {
    render(<TestComparisonTable medicalData={[
      lab('Ferritin', '20', '2026-01-10'), lab('Ferritin', '30', '2026-06-10'),
      lab('TSH', '2.1', '2026-03-05', 'mU/L'), lab('TSH', '2.4', '2026-09-05', 'mU/L'),
    ]} />);
    const tsh = rowOf('TSH');
    expect(within(tsh).getByText('5 Mar 2026')).toBeInTheDocument();
    expect(within(tsh).getByText('5 Sep 2026')).toBeInTheDocument();
    expect(within(rowOf('Ferritin')).getByText('10 Jan 2026')).toBeInTheDocument();
  });

  it('latest unit only, one test per spelling, a re-upload once, decimal commas read', () => {
    render(<TestComparisonTable medicalData={[
      lab('Glucose', '90', '2025-09-01', 'mg/dL'),
      lab('Glucose', '5,1', '2025-12-01', 'mmol/L'),
      lab('glucose ', '5,4', '2026-02-01', 'mmol/l'),
      lab('Glucose', '5,4', '2026-02-01', 'mmol/l', { document_id: 'again' }),
    ]} />);
    const g = rowOf('Glucose');
    expect(within(g).queryByText('90')).toBeNull();
    expect(within(g).getByText('5.1')).toBeInTheDocument();
    expect(within(g).getAllByText('5.4')).toHaveLength(1);
    expect(within(g).getByText('+6%')).toBeInTheDocument();
  });

  it('nothing to compare after a re-upload of a single report', () => {
    const { container } = render(<TestComparisonTable medicalData={[
      lab('Ferritin', '20', '2026-01-10'), lab('Ferritin', '20', '2026-01-10', 'µg/L', { document_id: 'again' }),
    ]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
