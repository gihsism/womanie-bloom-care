// QA 2026-12-21 (postpartum): self-harm thoughts always get help numbers.
// Findings and sources: docs/qa-2026-12-21-postpartum.md (#2).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// A stable user: a new object every render re-runs the screener's load effect forever.
const h = vi.hoisted(() => ({ toast: vi.fn(), user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import EpdsScreener from './EpdsScreener';

beforeEach(() => { localStorage.clear(); h.toast.mockReset(); });

describe('#2 EPDS: a positive item 10 toast carries the help numbers', () => {
  it('"Hardly ever" on question 10: the toast names 143 and 144', () => {
    render(<EpdsScreener mode="postpartum" />);
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    const groups = screen.getAllByRole('group');
    groups.forEach((g, i) => {
      const buttons = within(g).getAllByRole('button');
      fireEvent.click(i === 9 ? buttons[1] : buttons[0]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Score it' }));
    const arg = h.toast.mock.calls.at(-1)?.[0] as { title: string; description: string };
    expect(arg.description).toMatch(/143/);
    expect(arg.description).toMatch(/144/);
    expect(arg.description).not.toMatch(/consider reaching out/);
    // The result card on the page says the same.
    expect(screen.getByText(/thoughts of harming yourself have come up/).textContent).toMatch(/Die Dargebotene Hand on 143/);
  });
});
