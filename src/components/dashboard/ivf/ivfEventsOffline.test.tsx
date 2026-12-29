// QA 2026-12-24: offline, ticking a treatment done (or deleting it) in the
// IVF calendar did nothing at all: no change, no message.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { format } from 'date-fns';

const h = vi.hoisted(() => ({ toast: vi.fn(), writes: [] as string[], auth: { user: { id: 'u1' } } }));
const today = format(new Date(), 'yyyy-MM-dd');

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/integrations/db/client', () => {
  const chain = (table: string, op: string): unknown => new Proxy(() => {}, {
    get: (_t, k) => {
      if (k === 'then') {
        return (res: (v: unknown) => void) => {
          if (op === 'update' || op === 'delete') { h.writes.push(op); return res({ data: null, error: { message: 'Failed to fetch' } }); }
          const rows = table === 'ivf_events' ? [{ id: 'e1', user_id: 'u1', event_date: today, event_time: '20:00', event_type: 'injection', title: 'FSH (Follitropin)', description: null, is_completed: false, remind_before_minutes: 30, created_at: '', updated_at: '' }] : [];
          return res({ data: rows, error: null });
        };
      }
      return () => chain(table, k === 'update' || k === 'delete' ? String(k) : op);
    },
  });
  return { db: { from: (t: string) => chain(t, 'select') } };
});
vi.mock('@/hooks/useLifeEvents', () => ({ useLifeEvents: () => ({ events: [], add: vi.fn(async () => true), error: null }) }));
vi.mock('@/lib/push', () => ({
  fetchPushConfig: async () => ({ enabled: false }), pushSupport: () => 'unsupported', readPushEnv: () => ({}),
  currentSubscription: async () => null, serverPushState: async () => null, updatePushPrefs: async () => true,
}));

import IVFTracker from '../IVFTracker';

beforeEach(() => { localStorage.clear(); h.toast.mockClear(); h.writes = []; });

async function openToday() {
  render(<MemoryRouter><IVFTracker ivfStartDate={new Date()} ivfPhase="stimulation" onSetIVFStart={vi.fn()} onUpdatePhase={vi.fn()} /></MemoryRouter>);
  const day = await screen.findByRole('button', { name: /FSH \(Follitropin\)/, pressed: false });
  fireEvent.click(day);
}

describe('IVF calendar: failed saves say so', () => {
  it('a Done tick that is not saved shows "Not saved"', async () => {
    await openToday();
    fireEvent.click(await screen.findByRole('button', { name: 'Done: FSH (Follitropin)' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Not saved', variant: 'destructive' })));
    expect(h.writes).toEqual(['update']);
  });

  it('a delete that fails shows "Not deleted"', async () => {
    await openToday();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete FSH (Follitropin)' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Not deleted' })));
  });
});
