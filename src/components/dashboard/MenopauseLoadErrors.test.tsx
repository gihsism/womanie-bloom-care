import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The db client never throws: a failed load comes back as `error`. The
// menopause calendar, trends and Home hero read it as "nothing logged".

// A stable auth value, as the real context gives (a new user object on
// every render would reload forever).
const h = vi.hoisted(() => ({ fail: true, calls: 0, auth: { user: { id: 'u1' } } }));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'gte', 'order', 'limit']) chain[m] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => {
        h.calls++;
        return Promise.resolve(h.fail ? { data: null, error: { message: 'down' } } : { data: [], error: null }).then(ok);
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/hooks/useUserHealthContext', () => ({ useUserHealthContext: () => ({ age: 52 }) }));

import MenopauseSymptomCalendar from './MenopauseSymptomCalendar';
import MenopauseSymptomTrends from './MenopauseSymptomTrends';
import MenopauseBodyMap from './MenopauseBodyMap';

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

beforeEach(() => { h.fail = true; h.calls = 0; });

describe('menopause screens when her logs cannot be loaded', () => {
  it('symptom calendar: says it could not load, and Try again loads it', async () => {
    wrap(<MenopauseSymptomCalendar mode="menopause" />);
    expect(await screen.findByText(/couldn't load your symptom calendar/)).toBeInTheDocument();
    h.fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Last 60 days')).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load/)).toBeNull();
  });

  it('symptom trends: says it could not load instead of showing no logs', async () => {
    wrap(<MenopauseSymptomTrends mode="menopause" />);
    expect(await screen.findByText(/couldn't load your symptoms over time/)).toBeInTheDocument();
    expect(screen.queryByText('Your symptoms over time')).toBeNull();
    h.fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your symptoms over time')).toBeInTheDocument();
  });

  it('Home hero: says it could not load instead of "Log hot flushes and your last period"', async () => {
    wrap(<MenopauseBodyMap mode="menopause" />);
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your logs");
    expect(screen.queryByText(/Log hot flushes and your last period/)).toBeNull();
  });

  it('Home hero: loaded with nothing logged still invites her to log', async () => {
    h.fail = false;
    wrap(<MenopauseBodyMap mode="menopause" />);
    await waitFor(() => expect(screen.getByText(/Log hot flushes and your last period/)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
