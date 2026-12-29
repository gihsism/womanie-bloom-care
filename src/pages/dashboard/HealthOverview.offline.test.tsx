import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-24 (API 500 / offline, by route interception on womanie.info):
// Health overview said "Nothing to chart yet" although nothing could be read.

const h = vi.hoisted(() => ({ offline: true }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(h.offline ? { data: null, error: new TypeError('Failed to fetch') } : { data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));
vi.mock('@/components/UserMenu', () => ({ default: () => null }));

import HealthOverview from './HealthOverview';

describe('Health overview when the records cannot be read', () => {
  it('says it could not load instead of "Nothing to chart yet"; Try again loads again', async () => {
    render(<MemoryRouter><HealthOverview /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your results and periods just now");
    expect(screen.queryByText('Nothing to chart yet')).toBeNull();
    h.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing to chart yet')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
