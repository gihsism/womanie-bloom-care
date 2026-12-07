import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { format, subDays } from 'date-fns';
import DoctorPatientTrackingSummary from './DoctorPatientTrackingSummary';

const d = (n: number) => format(subDays(new Date(), n), 'yyyy-MM-dd');

describe('DoctorPatientTrackingSummary', () => {
  it('shows the cycle line in whole days, like the Trends tab', () => {
    const { container } = render(
      <DoctorPatientTrackingSummary
        periodRecords={[
          { period_start_date: d(68), cycle_length: 28 },
          { period_start_date: d(40), cycle_length: 28 },
          { period_start_date: d(12), cycle_length: 28 },
        ]}
        signals={[]}
        lifeStage="menstrual-cycle"
      />,
    );
    expect(container.textContent).toContain('28 days, regular');
    expect(container.textContent).toContain('(2 cycles)');
    expect(container.textContent).not.toMatch(/±|28\.0d/);
  });
});
