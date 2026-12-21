import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MissedPillGuidance from './MissedPillGuidance';

describe('MissedPillGuidance sheet', () => {
  it('pre-selects the hours from her pill time and updates the steps on a tap', () => {
    render(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="combined" estimatedHours={30} packDay={10} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByText('One pill missed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '24–48 h' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '48 h to under 8 days' }));
    expect(screen.getByText('Two or more pills missed')).toBeInTheDocument();
    // Week 2 (pack day 10): low risk under IENK 8.2026, so no alarm heading.
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
    expect(screen.getByText(/ask your pharmacist or doctor/)).toBeInTheDocument();
  });
  it('desogestrel: 8 hours late is still protected', () => {
    render(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="pop-desogestrel" estimatedHours={8} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByText('Late, but you are still protected')).toBeInTheDocument();
  });
  it('names its sources and the 3-hour vomiting rule for the combined pill', () => {
    render(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="combined" estimatedHours={2} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByTestId('missed-pill-sources').textContent).toMatch(/IENK.*FSRH .*CDC U\.S\. Selected Practice Recommendations/);
    expect(screen.getByTestId('missed-pill-sickness').textContent).toMatch(/^Vomiting within 3 hours of a pill, or severe diarrhoea for more than 24 hours/);
  });
  it('mini-pill: the vomiting window follows FSRH POP 2022 Table 2 for the chosen type', () => {
    const { rerender } = render(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="pop-traditional" estimatedHours={1} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByTestId('missed-pill-sickness').textContent).toMatch(/within 2 hours of a pill.*more than 3 hours after your usual time/);
    rerender(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="pop-desogestrel" estimatedHours={1} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByTestId('missed-pill-sickness').textContent).toMatch(/within 3–4 hours of a pill.*more than 12 hours after your usual time/);
  });
  it('combined pill: the IENK 8.2026 rule (less than 24 h late = late) is shown with its source; not on a mini-pill', () => {
    const { rerender } = render(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="combined" estimatedHours={8} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.getByTestId('missed-pill-rule-source').textContent).toMatch(/less than 24 hours late.*IENK, August 2026/);
    expect(screen.getByTestId('missed-pill-sources').textContent).toContain('IENK, August 2026');
    rerender(
      <MissedPillGuidance open onOpenChange={vi.fn()} pillType="pop-desogestrel" estimatedHours={8} packDay={null} onChangePillType={vi.fn()} />,
    );
    expect(screen.queryByTestId('missed-pill-rule-source')).toBeNull();
  });
});
