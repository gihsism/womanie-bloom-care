import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// QA 2026-12-10, round 2: offline, the stage page's other cards (cervical
// screening, medicines...) still showed their empty state ("Add your last
// smear...", "Add the medicines...") as if the account were empty. Each now
// says it couldn't load, with Try again (the shared LoadFailed card).

const h = vi.hoisted(() => ({ offline: true }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'gte', 'order', 'limit']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(h.offline ? { data: null, error: new TypeError('Failed to fetch') } : { data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/hooks/useLifeEvents', () => ({
  useLifeEvents: () => ({ events: [], error: null, add: vi.fn(), remove: vi.fn() }),
  insertLifeEvent: vi.fn(async () => null),
}));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import MedicineLog from './MedicineLog';
import CervicalScreeningCard from './CervicalScreeningCard';
import OvulationTestsCard from './OvulationTestsCard';

beforeEach(() => { h.offline = true; localStorage.clear(); });

describe('Stage page cards when her data cannot be loaded', () => {
  it('Medicines: says so, not "Add the medicines..."; Try again loads again', async () => {
    render(<MedicineLog stage="menstrual-cycle" />);
    expect(await screen.findByText("We couldn't load your medicines just now. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.queryByText(/Add the medicines, vitamins or supplements/)).toBeNull();
    h.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Add the medicines, vitamins or supplements/)).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load your medicines/)).toBeNull();
  });

  it('Cervical screening: no tests on this phone and the account unreachable -> couldn\'t load; back online -> the real empty state', async () => {
    render(<CervicalScreeningCard mode="menstrual-cycle" />);
    expect(await screen.findByText("We couldn't load your cervical screening tests just now. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.queryByText(/Add your last smear or HPV test/)).toBeNull();
    h.offline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Add your last smear or HPV test/)).toBeInTheDocument();
  });

  it('Cervical screening: tests already on this phone still show offline', async () => {
    vi.resetModules();
    localStorage.setItem('womanie_cervical_u1', JSON.stringify([{ date: '2025-03-04', test: 'hpv', result: 'normal', followUp: null }]));
    const { default: Card } = await import('./CervicalScreeningCard');
    render(<Card mode="menstrual-cycle" />);
    expect(await screen.findByText('Next screening: 4 Mar 2028.')).toBeInTheDocument();
    await new Promise(r => setTimeout(r, 0));
    expect(screen.queryByText(/couldn't load your cervical screening/)).toBeNull();
  });

  it('Ovulation tests: says so, not "Log your last period..."', async () => {
    render(<OvulationTestsCard cycleLength={28} />);
    expect(await screen.findByText("We couldn't load your ovulation tests just now. Check your connection and try again.")).toBeInTheDocument();
    expect(screen.queryByText(/Log your last period to see your fertile window/)).toBeNull();
  });
});
