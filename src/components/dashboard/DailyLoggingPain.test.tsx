import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// Today's log -> Period pain: a 0-10 score and "kept me from my usual
// things", saved as note segments and read back when the log reopens.

const h = vi.hoisted(() => ({
  existing: null as null | Record<string, unknown>,
  upserts: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      let op: 'select' | 'upsert' | 'insert' = 'select';
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.upsert = (r: Record<string, unknown>) => { op = 'upsert'; h.upserts.push(r); return chain; };
      chain.insert = () => { op = 'insert'; return chain; };
      const result = () => {
        if (op !== 'select') return { data: null, error: null };
        if (table === 'daily_health_signals') return { data: h.existing, error: null };
        return { data: null, error: null };
      };
      chain.maybeSingle = () => Promise.resolve(result());
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
      return chain;
    },
  },
}));
// One stable user object: a new one per render would reload the log in a loop.
const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/lib/data-events', () => ({ emitHealthDataChange: () => {} }));

import DailyLogging from './DailyLogging';
import { installDayLogFetch } from '@/test/dayLogFetch';

// Saves go to POST /api/me/day-log (a merge), recorded here like the old upsert.
installDayLogFetch(row => { h.upserts.push(row); });

beforeEach(() => {
  localStorage.clear();
  h.existing = null;
  h.upserts = [];
});

describe("today's log: period pain", () => {
  it('saves the score and the "kept me from my usual things" tick', async () => {
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    const group = screen.getByRole('group', { name: /Period pain/ });
    fireEvent.click(within(group).getByRole('button', { name: '7 out of 10, severe' }));
    expect(screen.getByText('Period pain: 7/10, severe')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /kept me from my usual things/ }));
    fireEvent.click(screen.getByRole('button', { name: /Save today's log/ }));
    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0].notes).toBe('Pain: 7/10. Pain limited activities');
  });

  it('reads a saved score back and keeps it out of the free-text note', async () => {
    h.existing = { notes: 'Flow: heavy. Pain: 5/10. Pain limited activities. hot water bottle helped', mood: null, symptoms: null, discharge: null };
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    await waitFor(() => expect(screen.getByRole('button', { name: '5 out of 10, moderate' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('checkbox', { name: /kept me from my usual things/ })).toBeChecked();
    expect(screen.getByLabelText('Notes (optional)')).toHaveValue('hot water bottle helped');
    fireEvent.click(screen.getByRole('button', { name: /Save today's log/ }));
    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0].notes).toBe('Flow: heavy. Pain: 5/10. Pain limited activities. hot water bottle helped');
  });

  it('on a bleeding day saves the heavy-period ticks; without a flow they are not offered', async () => {
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    expect(screen.queryByRole('checkbox', { name: /Soaked a pad or tampon/ })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: 'Period flow' })).getByRole('button', { name: 'Heavy' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Soaked a pad or tampon/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Clots about 2.5 cm/ }));
    fireEvent.click(screen.getByRole('button', { name: /Save today's log/ }));
    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0].notes).toBe('Flow: heavy. Soaked through in 2h. Clots 2.5cm+');
  });

  it('reads the heavy-period ticks back and keeps them out of the note', async () => {
    h.existing = { notes: 'Flow: heavy. Clots 2.5cm+. tired', mood: null, symptoms: null, discharge: null };
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Clots about 2.5 cm/ })).toBeChecked());
    expect(screen.getByRole('checkbox', { name: /Soaked a pad or tampon/ })).not.toBeChecked();
    expect(screen.getByLabelText('Notes (optional)')).toHaveValue('tired');
  });

  it('saves and reads back "Bleeding after sex"', async () => {
    h.existing = { notes: 'Bleeding after sex. ok', mood: null, symptoms: null, discharge: null };
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    const box = screen.getByRole('checkbox', { name: 'Bleeding after sex' });
    await waitFor(() => expect(box).toBeChecked());
    expect(screen.getByLabelText('Notes (optional)')).toHaveValue('ok');
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /Save today's log/ }));
    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0].notes).toBe('ok');
  });

  it('is not shown in pregnancy', () => {
    render(<DailyLogging selectedMode="pregnancy" />);
    expect(screen.queryByRole('group', { name: /Period pain/ })).not.toBeInTheDocument();
  });

  it('"Before first period" has the period fields but no sex-related item', () => {
    render(<DailyLogging selectedMode="pre-menstrual" />);
    expect(screen.getByText(/It kept me from my usual things/)).toBeInTheDocument();
    expect(screen.queryByText('Bleeding after sex')).toBeNull();
    expect(screen.queryByText(/Intercourse/i)).toBeNull();
    expect(screen.queryByText('LH Test')).toBeNull();
  });
});
