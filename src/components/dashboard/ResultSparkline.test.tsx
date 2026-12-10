import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ResultSparkline from './ResultSparkline';

describe('ResultSparkline text alternative', () => {
  it('hides the drawing and reads the latest and previous readings', () => {
    const { container } = render(
      <ResultSparkline
        points={[
          { value: 42, date: '2026-12-03T12:00:00', status: 'normal' },
          { value: 30, date: '2026-06-01T12:00:00', status: 'abnormal' },
          { value: 38, date: '2026-10-01T12:00:00', status: 'normal' },
        ]}
      />,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Trend: latest 42 on 3 Dec 2026, previous 38 on 1 Oct 2026.')).toHaveClass('sr-only');
  });

  it('renders nothing for a single reading', () => {
    const { container } = render(<ResultSparkline points={[{ value: 1, date: '2026-01-01T12:00:00', status: null }]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
