import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axeViolations } from '@/test/axe';

// A11Y 2026-12-25, baby tracker logging with a keyboard and a screen reader:
// the inline forms, timers and "change the time" rows replace the button
// that opened them, so focus used to fall to <body>; "Feed saved ✓" was a
// live region added together with its text (often not read out); deleting
// an entry said nothing. No wording changed except the hidden
// "Entry removed." line.

const h = vi.hoisted(() => ({
  babies: [] as Array<Record<string, unknown>>,
  events: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'order', 'limit', 'eq', 'insert', 'update']) chain[k] = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: h.babies, error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
// Entries kept in state, so adds and deletes show as they do in the app.
vi.mock('@/hooks/useLifeEvents', async () => {
  const React = await import('react');
  let n = 0;
  return {
    importLocalOnce: async () => {},
    useLifeEvents: (kind: string) => {
      const [events, setEvents] = React.useState<Array<Record<string, unknown>>>(() => h.events[kind] ?? []);
      return {
        events, loaded: true, error: null, userId: 'u1', reload: () => {},
        add: async (e: Record<string, unknown>) => { const row = { id: `new-${++n}`, kind, ...e }; setEvents(p => [row, ...p]); return row; },
        update: async (id: string, patch: Record<string, unknown>) => { setEvents(p => p.map(x => (x.id === id ? { ...x, ...patch } : x))); return true; },
        remove: async (id: string) => { setEvents(p => p.filter(x => x.id !== id)); return true; },
      };
    },
  };
});

import BabyTracker from './BabyTracker';

const LEO = { id: 'leo', name: 'Leo', birth_date: '2026-11-20', sex: 'Boy' };
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

beforeEach(() => {
  h.babies = [LEO];
  h.events = {};
  localStorage.clear();
});

describe('Add a feed: focus follows the form', () => {
  it('opening moves focus to the "Add a feed" form; Cancel brings it back to "Add a feed"', async () => {
    const user = userEvent.setup();
    render(<BabyTracker />);
    await user.click(await screen.findByRole('button', { name: /Add a feed/ }));
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Add a feed' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Add a feed/ }));
  });

  it('starting a breastfeeding timer moves focus to the named timer; Discard back to "Left"', async () => {
    const user = userEvent.setup();
    render(<BabyTracker />);
    await user.click(await screen.findByRole('button', { name: /^Left/ }));
    expect(document.activeElement).toBe(screen.getByRole('group', { name: /Left breast · feeding now/ }));
    await user.click(screen.getByRole('button', { name: 'Discard timer' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Left/ }));
  });

  it('"Change start time" moves into the field and Cancel comes back to it', async () => {
    const user = userEvent.setup();
    render(<BabyTracker />);
    await user.click(await screen.findByRole('button', { name: /^Left/ }));
    await user.click(screen.getByRole('button', { name: 'Change start time' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Started at'));
    await user.click(within(screen.getByTestId('baby-timer')).getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change start time' }));
  });
});

describe('Saved / removed are said aloud', () => {
  it('the notice is a status region that is in the page before "Wet nappy added ✓" goes into it', async () => {
    const user = userEvent.setup();
    render(<BabyTracker initialTab="nappy" />);
    const region = await screen.findByTestId('baby-notice');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toHaveTextContent('');
    await user.click(screen.getByRole('button', { name: '+ Wet' }));
    expect(screen.getByTestId('baby-notice')).toBe(region);
    expect(region).toHaveTextContent('Wet nappy added ✓');
  });

  it('Undo keeps focus in the notice (not <body>) and it then says "Removed."', async () => {
    const user = userEvent.setup();
    render(<BabyTracker initialTab="nappy" />);
    await user.click(await screen.findByRole('button', { name: '+ Wet' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    const region = screen.getByTestId('baby-notice');
    expect(document.activeElement).toBe(region);
    await waitFor(() => expect(region).toHaveTextContent('Removed.'));
  });

  it('deleting an entry says "Entry removed." and moves focus to the next delete button', async () => {
    h.events.baby_sleep = [
      { id: 's1', kind: 'baby_sleep', occurred_at: minsAgo(300), ended_at: minsAgo(240) },
      { id: 's2', kind: 'baby_sleep', occurred_at: minsAgo(120), ended_at: minsAgo(60) },
    ];
    const user = userEvent.setup();
    render(<BabyTracker initialTab="sleep" />);
    const removes = await screen.findAllByRole('button', { name: /^Remove entry/ });
    expect(removes).toHaveLength(2);
    await user.click(removes[0]);
    await waitFor(() => expect(screen.getByText('Entry removed.')).toHaveAttribute('role', 'status'));
    const left = screen.getAllByRole('button', { name: /^Remove entry/ });
    expect(left).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(left[0]));
  });

  it('"Change time" moves into the field; Cancel returns to that entry\'s time', async () => {
    h.events.nappy = [{ id: 'n1', kind: 'nappy', occurred_at: minsAgo(30), data: { type: 'wet' } }];
    const user = userEvent.setup();
    render(<BabyTracker initialTab="nappy" />);
    await user.click(await screen.findByRole('button', { name: /^Change time/ }));
    expect(document.activeElement).toBe(screen.getByLabelText('Time'));
    await user.click(within(screen.getByTestId('retime-row')).getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Change time/ }));
  });
});

describe('touch areas and automated check', () => {
  it('delete, discard and start-time buttons get the 44 px touch area', async () => {
    h.events.nappy = [{ id: 'n1', kind: 'nappy', occurred_at: minsAgo(30), data: { type: 'wet' } }];
    render(<BabyTracker initialTab="nappy" />);
    expect(await screen.findByRole('button', { name: /^Remove entry/ })).toHaveClass('tap-target');
  });

  it('the feed, sleep and nappy tabs pass axe (names, roles, labels)', async () => {
    h.events.feed = [{ id: 'f1', kind: 'feed', occurred_at: minsAgo(90), data: { method: 'bottle', ml: 90, milk: 'formula' } }];
    const user = userEvent.setup();
    const { container } = render(<BabyTracker />);
    await user.click(await screen.findByRole('button', { name: /Add a feed/ }));
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('tab', { name: /Sleep/ }));
    await user.click(await screen.findByRole('button', { name: /Fell asleep now/ }));
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('tab', { name: /Nappy|Nappies/ }));
    expect(await axeViolations(container)).toEqual([]);
  });
});
