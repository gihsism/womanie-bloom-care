import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/db/client', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'order', 'limit']) q[k] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return { db: { from: () => q } };
});

import PostpartumContraceptionCard from './PostpartumContraceptionCard';

const birthWeeksAgo = (w: number) => {
  const d = new Date(); d.setDate(d.getDate() - w * 7 - 1);
  localStorage.setItem('womanie_postpartum_birth_u1', d.toISOString().slice(0, 10));
};

describe('PostpartumContraceptionCard', () => {
  beforeEach(() => localStorage.clear());

  it('only after the birth', () => {
    const { container } = render(<PostpartumContraceptionCard mode="pregnancy" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says fertility can return from 3 weeks and checks the breastfeeding conditions', async () => {
    birthWeeksAgo(5);
    render(<PostpartumContraceptionCard mode="postpartum" />);
    await act(async () => {});
    expect(screen.getByText(/You are 5 weeks after the birth, so this applies now/)).toBeInTheDocument();
    expect(screen.getByText(/breastfeeding alone is not reliable contraception/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Only breast milk/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /No period/ }));
    expect(screen.getByText(/up to 98% effective/)).toBeInTheDocument();
    // While breastfeeding the combined pill waits until week 6.
    expect(screen.getByText('Combined pill, ring or patch').closest('li')!.textContent).toContain('From week 6');
    fireEvent.click(screen.getByRole('switch', { name: 'I am breastfeeding' }));
    expect(screen.getByText('Combined pill, ring or patch').closest('li')!.textContent).toContain('Now');
  });
});
