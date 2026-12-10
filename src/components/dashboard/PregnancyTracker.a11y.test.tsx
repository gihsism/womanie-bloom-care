import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { addDays } from 'date-fns';

// Pregnancy page, "Baby at Week N" with a screen reader: the week picture
// is a real button that says what it opens (it was an image named "Baby
// development"), and the fruit picture is not read on top of "Size of a ...".

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('./KickCounter', () => ({ default: () => null }));
vi.mock('./ContractionTimer', () => ({ default: () => null }));
vi.mock('./HospitalBagChecklist', () => ({ default: () => null }));
vi.mock('./BirthPlanCard', () => ({ default: () => null }));
vi.mock('./GuidesSection', () => ({ default: () => null }));
vi.mock('./BabyImage3DOverlay', () => ({ default: () => null }));

import PregnancyTracker from './PregnancyTracker';

describe('PregnancyTracker accessibility', () => {
  it('the week picture is a named button and the size picture is decorative', () => {
    const { container } = render(
      <PregnancyTracker dueDate={addDays(new Date(), 100)} onSetDueDate={() => {}} onResetPregnancy={() => {}} />,
    );
    const btn = screen.getByRole('button', { name: /^Your baby at week \d+: tap to see this week in 3D$/ });
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.querySelector('img')).toHaveAttribute('alt', '');
    expect(screen.queryByRole('img', { name: 'Baby development' })).toBeNull();
    const size = screen.getByText(/^Size of a /);
    const row = size.parentElement!;
    for (const img of row.querySelectorAll('img')) expect(img).toHaveAttribute('alt', '');
    expect(row.querySelector('[role="img"]')).toBeNull();
    expect(container.querySelectorAll('img:not([alt])')).toHaveLength(0);
  });
});
