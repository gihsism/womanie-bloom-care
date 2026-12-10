import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Home showed the first baby saved: with an older child added first, a
// newborn's feeds never reached Home. It now shows the youngest baby, as
// the baby tracker and the after-birth page do.

const h = vi.hoisted(() => ({
  babies: [
    { id: 'anna', name: 'Anna', birth_date: '2023-03-01', sex: 'Girl' },
    { id: 'leo', name: 'Leo', birth_date: '2026-11-20', sex: 'Boy' },
  ],
  homeCardBaby: null as string | null,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.babies, error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLifeEvents', () => ({ useLifeEvents: () => ({ events: [], loaded: true }) }));
vi.mock('@/components/dashboard/BabyHomeCard', () => ({
  default: ({ babyId }: { babyId: string }) => { h.homeCardBaby = babyId; return null; },
}));

import BabyBodyMap from './BabyBodyMap';

describe('BabyBodyMap (Home, after birth)', () => {
  it('shows the youngest baby, not the first one saved', async () => {
    render(<MemoryRouter><BabyBodyMap /></MemoryRouter>);
    expect(await screen.findByText(/^Leo ·/)).toBeInTheDocument();
    expect(h.homeCardBaby).toBe('leo');
  });
});
