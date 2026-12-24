// QA round 4 (2026-12-24): the doctor opens the chart just after midnight
// in Zurich (UTC is still yesterday); a bleed after sex logged today counts.
process.env.TZ = 'Europe/Zurich';

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import DoctorPatientTrackingSummary from './DoctorPatientTrackingSummary';

afterEach(() => { vi.useRealTimers(); });

describe('DoctorPatientTrackingSummary after midnight in Zurich', () => {
  it("shows today's 'after sex' bleed at 00:30", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 0, 30));
    const { container } = render(
      <DoctorPatientTrackingSummary
        periodRecords={[{ period_start_date: '2026-11-20', cycle_length: 28 }]}
        signals={[{ signal_date: '2026-12-11', notes: 'Bleeding after sex', discharge: null } as never]}
        lifeStage="menstrual-cycle"
      />,
    );
    expect(container.textContent).toContain('after sex on 1 day');
  });
});
