// QA 2026-12-22 (medical review open point 1): early-pregnancy ectopic /
// miscarriage signs on the pregnancy warning card before about 12 weeks.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import PregnancyWarningSignsCard from './PregnancyWarningSignsCard';

describe('PregnancyWarningSignsCard: early pregnancy signs', () => {
  it('week 7: 144 line first (tappable), then one-sided pain, shoulder tip, lumps -> gynaecologist today or emergency department', () => {
    render(<PregnancyWarningSignsCard week={7} />);
    const b = screen.getByTestId('early-pregnancy-signs');
    const t = b.textContent ?? '';
    expect(t).toMatch(/Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint/);
    expect(t).toMatch(/pain low down in your tummy \(often on one side\), pain in the tip of your shoulder/i);
    expect(t).toMatch(/pink, grey or white lumps coming out of your vagina/);
    expect(t).toMatch(/contact your gynaecologist today\. If you cannot reach them today, go to a hospital emergency department\./);
    expect(t).toMatch(/ectopic pregnancy/);
    expect(t.indexOf('Call 144')).toBeLessThan(t.indexOf('contact your gynaecologist'));
    expect(b.querySelector('a[href="tel:144"]')).not.toBeNull();
    // Bleeding stays "call now" (the card's own list), never downgraded to "today".
    expect(t).not.toMatch(/light bleeding/);
    expect(screen.getByText('Bleeding from the vagina')).toBeInTheDocument();
  });

  it('week unknown: shown (safer); from 12 weeks: not shown', () => {
    const { unmount } = render(<PregnancyWarningSignsCard week={null} />);
    expect(screen.getByTestId('early-pregnancy-signs')).toBeInTheDocument();
    unmount();
    render(<PregnancyWarningSignsCard week={12} />);
    expect(screen.queryByTestId('early-pregnancy-signs')).toBeNull();
  });
});
