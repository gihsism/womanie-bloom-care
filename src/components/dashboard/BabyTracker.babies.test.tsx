import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// A second baby: she could only ever add one, and the tracker opened on
// the first baby saved even when a newborn came later.

const h = vi.hoisted(() => ({
  babies: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<Record<string, unknown>>,
  failInsert: false,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      let op = 'select';
      let values: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.eq = () => chain;
      chain.insert = (v: Record<string, unknown>) => { op = 'insert'; values = v; return chain; };
      chain.update = () => { op = 'update'; return chain; };
      chain.then = (ok: (v: unknown) => unknown) => {
        if (op === 'insert') {
          if (h.failInsert) return Promise.resolve({ data: null, error: { message: 'down' } }).then(ok);
          h.inserts.push(values);
          return Promise.resolve({ data: [{ id: 'new-baby', sex: null, ...values }], error: null }).then(ok);
        }
        return Promise.resolve({ data: op === 'select' ? h.babies : null, error: null }).then(ok);
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useLifeEvents', () => ({
  useLifeEvents: () => ({ events: [], loaded: true, error: null, add: vi.fn(async () => true), update: vi.fn(), remove: vi.fn(), reload: vi.fn(), userId: 'u1' }),
  importLocalOnce: async () => {},
}));

import BabyTracker from './BabyTracker';

const ANNA = { id: 'anna', name: 'Anna', birth_date: '2023-03-01', sex: 'Girl' };
const LEO = { id: 'leo', name: 'Leo', birth_date: '2026-11-20', sex: 'Boy' };

beforeEach(() => { h.babies = []; h.inserts = []; h.failInsert = false; localStorage.clear(); });

describe('BabyTracker with more than one baby', () => {
  it('opens on the youngest baby, even when an older child was added first', async () => {
    h.babies = [ANNA, LEO];
    render(<BabyTracker />);
    expect(await screen.findByRole('button', { name: 'Leo', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anna', pressed: false })).toBeInTheDocument();
  });

  it('"Add another baby" adds a second baby and switches to her', async () => {
    h.babies = [ANNA];
    render(<BabyTracker />);
    fireEvent.click(await screen.findByRole('button', { name: /Add another baby/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mia' } });
    fireEvent.change(screen.getByLabelText('Birth date'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add baby' }));
    expect(await screen.findByRole('button', { name: 'Mia', pressed: true })).toBeInTheDocument();
    expect(h.inserts).toEqual([{ user_id: 'u1', name: 'Mia', birth_date: '2026-12-01' }]);
    // The form closes; Anna is still there to switch to.
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(screen.getByRole('button', { name: 'Anna', pressed: false })).toBeInTheDocument();
  });

  it('Cancel closes the form without adding anyone', async () => {
    h.babies = [ANNA];
    render(<BabyTracker />);
    fireEvent.click(await screen.findByRole('button', { name: /Add another baby/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBeNull());
    expect(h.inserts).toEqual([]);
  });

  it('a failed add says so and keeps the form', async () => {
    h.babies = [ANNA];
    h.failInsert = true;
    render(<BabyTracker />);
    fireEvent.click(await screen.findByRole('button', { name: /Add another baby/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add baby' }));
    expect(await screen.findByText('Could not save. Try again.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Mia');
  });

  it('a wrong bottle amount is announced as an alert tied to the field', async () => {
    h.babies = [LEO];
    render(<BabyTracker openAdd />);
    const form = await screen.findByRole('group', { name: 'Add a feed' });
    fireEvent.click(screen.getByRole('radio', { name: /Bottle/ }));
    fireEvent.change(screen.getByLabelText('Amount (ml)'), { target: { value: '-30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save feed' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Enter the amount in ml between 1 and 500');
    expect(screen.getByLabelText('Amount (ml)')).toHaveAttribute('aria-invalid', 'true');
    expect(form).toContainElement(alert);
  });
});
