import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import LabResultsView from './PatientResults';
import type { MedicalDataRow } from './types';

const row = (o: Partial<MedicalDataRow>): MedicalDataRow => ({
  id: 'r', document_id: 'd1', title: 'TSH', value: '2.0', unit: 'mU/L', reference_range: '0.4-4.0',
  status: 'normal', data_type: 'lab_result', date_recorded: '2026-06-01', notes: null, raw_data: null, ...o,
});

const outOfRange = () => screen.getByText('Out of range').closest('div.rounded-lg') as HTMLElement;

describe("doctor's Results tab", () => {
  it('a search never brings back a high reading a newer test superseded', () => {
    render(<LabResultsView documents={[]} periodRecords={[]} medicalData={[
      row({ id: 'old', value: '6.1', status: 'abnormal', date_recorded: '2026-01-10', notes: 'Raised TSH, recheck in 3 months' }),
      row({ id: 'new', value: '2.0', status: 'normal', date_recorded: '2026-06-01', notes: 'Back in range' }),
    ]} />);
    expect(screen.getByText('All latest results are in range.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search tests'), { target: { value: 'recheck' } });
    // The old row is still found in the panel list, but it is not "out of range" now.
    expect(screen.getByText('All latest results are in range.')).toBeInTheDocument();
    expect(screen.getByText('6.1 mU/L')).toBeInTheDocument();
  });

  it('the same report uploaded twice is listed once', () => {
    render(<LabResultsView documents={[]} periodRecords={[]} medicalData={[
      row({ id: 'a', document_id: 'd1' }),
      row({ id: 'b', document_id: 'd2' }),
    ]} />);
    expect(screen.getByText('Other · 1')).toBeInTheDocument();
    expect(screen.getAllByText('2.0 mU/L')).toHaveLength(1);
  });

  it('"elevated" / "decreased" get the same out-of-range badge colour as "abnormal"', () => {
    render(<LabResultsView documents={[]} periodRecords={[]} medicalData={[
      row({ id: 'e', title: 'CRP', status: 'elevated' }),
      row({ id: 'a', title: 'Ferritin', status: 'abnormal' }),
    ]} />);
    const box = outOfRange();
    const elevated = within(box).getByText('elevated');
    const abnormal = within(box).getByText('abnormal');
    expect(elevated.className).toBe(abnormal.className);
  });
});
