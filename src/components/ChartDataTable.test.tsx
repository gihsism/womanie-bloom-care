import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChartDataTable from './ChartDataTable';

// The screen-reader table behind a chart. The browser check is
// e2e-local/lab-results.spec.ts ("320 px phone"): no sideways scroll with
// a trend open.

describe('ChartDataTable', () => {
  it('is hidden by a wrapping sr-only box (a table itself cannot shrink to 1 px)', () => {
    const { container } = render(
      <ChartDataTable caption="Readings, oldest first" columns={['Date', 'Value']} rows={[['1 Dec 2025', '5.1 mmol/l']]} />,
    );
    const table = screen.getByRole('table', { name: 'Readings, oldest first' });
    expect(table).not.toHaveClass('sr-only');
    expect(table.parentElement).toHaveClass('sr-only');
    expect(container.firstElementChild).toBe(table.parentElement);
  });

  it('keeps row headers and cells for screen readers', () => {
    render(<ChartDataTable caption="Sleep by night" columns={['Night', 'Hours']} rows={[['Mon', 7.5]]} />);
    expect(screen.getByRole('rowheader', { name: 'Mon' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '7.5' })).toBeInTheDocument();
  });
});
