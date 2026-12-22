// QA 2026-12-21 (postpartum): self-harm thoughts always get help numbers.
// Findings and sources: docs/qa-2026-12-21-postpartum.md (#1).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { format, subDays } from 'date-fns';

// A stable user: a new object every render re-runs the screener's load effect forever.
const h = vi.hoisted(() => ({ toast: vi.fn(), user: { id: 'u1' } }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain; chain.order = () => chain; chain.limit = () => chain; chain.eq = () => chain; chain.insert = () => chain; chain.update = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('./BabyTracker', () => ({ default: () => null }));
vi.mock('./PostpartumLochiaCard', () => ({ default: () => null }));
vi.mock('./PostpartumPelvicFloor', () => ({ default: () => null }));
vi.mock('./PostpartumRecoveryCheckin', () => ({ default: () => null }));
vi.mock('./PostpartumNutrition', () => ({ default: () => null }));

import PostpartumDashboard from './PostpartumDashboard';

beforeEach(() => { localStorage.clear(); h.toast.mockReset(); });

describe('#1 Quick mood check-in: thoughts of harm are not a "for more than two weeks" item', () => {
  it('shows the self-harm line with 143 and 144, outside the two-week list', async () => {
    localStorage.setItem('womanie_postpartum_birth_u1', format(subDays(new Date(), 20), 'yyyy-MM-dd'));
    render(<PostpartumDashboard />);
    await screen.findByText('Quick mood check-in');
    const list = screen.getByRole('list', { name: 'Signs to watch for more than two weeks' });
    // Only a pointer to the help line below stays in the list (re-review).
    expect(within(list).queryByText(/Thoughts of harming/i)).toBeNull();
    const help = screen.getByText(/Thoughts of harming yourself or your baby/);
    expect(help.textContent).toMatch(/even once/);
    expect(help.textContent).toMatch(/143/);
    expect(help.textContent).toMatch(/144/);
  });
});

