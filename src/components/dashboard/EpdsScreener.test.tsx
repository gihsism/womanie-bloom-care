import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import EpdsScreener from './EpdsScreener';

// A screen reader user taking the mood check heard ten unlabelled runs of
// "Not at all", "Hardly ever"... with no question and no way to tell which
// answer she had picked. Each question is now a named group and the chosen
// answer is announced as pressed.
describe('EpdsScreener answers for screen readers', () => {
  beforeEach(() => localStorage.clear());

  it('each question is a group named by its text; the chosen answer is pressed', () => {
    render(<EpdsScreener mode="postpartum" />);
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    const groups = screen.getAllByRole('group');
    expect(groups).toHaveLength(10);
    const q10 = screen.getByRole('group', { name: /The thought of harming myself has occurred to me/ });
    const never = within(q10).getByRole('button', { name: 'Never' });
    expect(never).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(never);
    expect(never).toHaveAttribute('aria-pressed', 'true');
    expect(within(q10).getByRole('button', { name: 'Sometimes' })).toHaveAttribute('aria-pressed', 'false');
  });
});
