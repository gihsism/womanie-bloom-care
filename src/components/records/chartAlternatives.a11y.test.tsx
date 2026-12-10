import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import TestTrend from './TestTrend';
import ResultsRangeChart from '@/components/dashboard/ResultsRangeChart';

// Records charts with a screen reader (WCAG 1.1.1, 1.4.1): the drawn
// chart is hidden from assistive tech and the same numbers are offered as
// a table; an out-of-range value is said in words, not only in red.

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

describe('Records chart alternatives', () => {
  it("a test's trend has a table of its readings and the drawn chart is hidden", () => {
    const { container } = render(
      <TestTrend
        info={{
          unit: 'ng/mL',
          latestStatus: 'normal',
          data: [
            { date: '3 Jan 2026', value: 30, refLow: 15, refHigh: 150 },
            { date: '4 Jun 2026', value: 42, refLow: 15, refHigh: 150 },
          ],
        }}
      />,
    );
    const table = screen.getByRole('table', { name: 'Readings, oldest first' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[2]).getByRole('rowheader', { name: '4 Jun 2026' })).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('42 ng/mL');
    expect(rows[2]).toHaveTextContent('15–150');
    expect(container.querySelector('.recharts-responsive-container')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('a value outside the lab range says so in words, a normal one does not', () => {
    render(
      <ResultsRangeChart
        medicalData={[
          { id: '1', title: 'Ferritin', value: '8', unit: 'ng/mL', reference_range: '15-150', status: 'abnormal', data_type: 'lab_result' },
          { id: '2', title: 'TSH', value: '2.1', unit: 'mIU/L', reference_range: '0.4-4.0', status: 'normal', data_type: 'lab_result' },
        ]}
      />,
    );
    expect(screen.getAllByText(", outside your lab's range")).toHaveLength(1);
    expect(screen.getByText(", outside your lab's range").parentElement).toHaveTextContent('8 ng/mL');
  });
});
