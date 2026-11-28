// Runs with the device clock in New York: the visit on the prep sheet must
// still read in Swiss time (the time the practice and Visits use), labelled.
process.env.TZ = 'America/New_York';

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { VisitPrepSheet, type VisitPrepData } from './PrintVisitPrep';

const data: VisitPrepData = {
  name: 'Anna Muster',
  // 08:30 UTC = 09:30 in Zurich = 03:30 in New York.
  visit: { scheduled_at: '2026-12-02T08:30:00Z', doctor: 'Dr. Meier' },
  stage: 'menstrual-cycle',
  dueDate: null,
  periods: [],
  medicines: [],
  visitQuestions: null,
  unscheduledQuestions: null,
  results: [],
};

describe('VisitPrepSheet abroad', () => {
  it('prints the visit day and time in Swiss time, labelled', () => {
    const { container } = render(<VisitPrepSheet data={data} now={new Date('2026-11-25T10:00:00Z')} />);
    expect(container.textContent).toContain('Visit on 2 Dec 2026 at 09:30 (Swiss time) with Dr. Meier');
  });

  it('puts a late-evening Swiss visit on its Swiss day', () => {
    // 23:30 UTC on 1 Dec = 00:30 on 2 Dec in Zurich, still 1 Dec in New York.
    const late = { ...data, visit: { scheduled_at: '2026-12-01T23:30:00Z', doctor: null } };
    const { container } = render(<VisitPrepSheet data={late} now={new Date('2026-11-25T10:00:00Z')} />);
    expect(container.textContent).toContain('Visit on 2 Dec 2026 at 00:30 (Swiss time)');
  });
});
