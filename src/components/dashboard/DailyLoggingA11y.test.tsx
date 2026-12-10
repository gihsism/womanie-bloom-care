import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';

// QA 2026-12-10 (screen reader, phone width): in Today's log the chosen
// discharge was only shown by colour (no "pressed"), and the mood,
// discharge and symptom buttons were loose buttons with no group name.

const h = vi.hoisted(() => ({ existing: null as null | Record<string, unknown> }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit', 'upsert', 'insert']) chain[m] = () => chain;
      const result = () => ({ data: table === 'daily_health_signals' ? h.existing : null, error: null });
      chain.maybeSingle = () => Promise.resolve(result());
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
      return chain;
    },
  },
}));
const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('@/lib/data-events', () => ({ emitHealthDataChange: () => {} }));

import DailyLogging from './DailyLogging';

beforeEach(() => { localStorage.clear(); h.existing = null; });

describe("today's log for screen readers", () => {
  it('discharge is a named group and the chosen one is pressed', () => {
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    const group = screen.getByRole('group', { name: 'Discharge' });
    const egg = within(group).getByRole('button', { name: 'Egg white' });
    expect(egg).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(egg);
    expect(egg).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'None' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('a saved discharge reads back as pressed', async () => {
    h.existing = { discharge: 'creamy', mood: null, symptoms: null, notes: null };
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Discharge' })).getByRole('button', { name: 'Creamy' })).toHaveAttribute('aria-pressed', 'true'));
  });

  it('mood and symptoms are named groups; mood names have no emoji read aloud', () => {
    render(<DailyLogging selectedMode="menstrual-cycle" />);
    const mood = screen.getByRole('group', { name: 'How are you feeling?' });
    expect(within(mood).getByRole('button', { name: 'Happy' })).toBeInTheDocument();
    const symptoms = screen.getByRole('group', { name: 'Symptoms' });
    expect(within(symptoms).getByRole('button', { name: 'Headache' })).toHaveAttribute('aria-pressed', 'false');
  });
  it('after birth, lochia is a named group and the chosen amount is pressed (was colour only)', () => {
    render(<DailyLogging selectedMode="postpartum" />);
    const group = screen.getByRole('group', { name: 'Lochia (postpartum bleeding)' });
    const spotting = within(group).getByRole('button', { name: 'Spotting' });
    expect(spotting).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(spotting);
    expect(spotting).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'None' })).toHaveAttribute('aria-pressed', 'false');
  });
});
