// Final medical check of c5ca4555: the HELLP "maternity unit now" card
// compares the numbers; a lab flag on a mild value keeps the "today" card.
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import PersonalizedInsights from './PersonalizedInsights';

const lab = (title: string, value: string, unit: string | null, reference_range: string | null = null, status: string | null = null) => ({
  title, value, unit, reference_range, status, date_recorded: '2026-11-20', data_type: 'lab_result',
});
const titles = (data: ReturnType<typeof lab>[]) => {
  const { container, unmount } = render(<PersonalizedInsights medicalData={data} lifeStage="pregnancy" />);
  const out = [...container.querySelectorAll('h4')].map(h => h.textContent ?? '');
  unmount();
  return out;
};
const NOW = /call the maternity unit now/;
const TODAY = /needs checking today/;

describe('HELLP card: numbers decide the "maternity unit now" level', () => {
  it('lab-flagged mild values (platelets 140 L, ALT 40 H) stay on the "today" card', () => {
    const t = titles([lab('Platelets', '140', '10^9/L', null, 'low'), lab('ALT', '40', 'U/L', null, 'high')]);
    expect(t.some(x => TODAY.test(x))).toBe(true);
    expect(t.some(x => NOW.test(x))).toBe(false);
  });
  it('platelets 90 with ALT 80 (no range, app upper limit 35): maternity unit now', () => {
    const t = titles([lab('Platelets', '90', '10^9/L'), lab('ALT', '80', 'U/L')]);
    expect(t.some(x => NOW.test(x))).toBe(true);
  });
  it('platelets 90 with AST 80 but a lab upper limit of 50 (2 x 50 = 100): stays "today"', () => {
    const t = titles([lab('Platelets', '90', '10^9/L', '150-400'), lab('AST', '80', 'U/L', '10-50')]);
    expect(t.some(x => TODAY.test(x))).toBe(true);
    expect(t.some(x => NOW.test(x))).toBe(false);
  });
});
