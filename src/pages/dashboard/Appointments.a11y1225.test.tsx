import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axeViolations } from '@/test/axe';

// A11Y 2026-12-25, Visits: with two visits a screen reader's button list read
// "Add to calendar, Prep sheet, Reschedule, Cancel" twice with no way to tell
// which visit each belonged to. The names now start with the visible words
// and add whose visit and when (as the doctor side does). Touch areas 44 px.

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'order', 'update']) chain[k] = () => chain;
      chain.maybeSingle = () => Promise.resolve({ data: { life_stage: 'menstrual-cycle' }, error: null });
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/components/dashboard/VisitPrepCard', () => ({ default: () => null }));
vi.mock('@/components/dashboard/DoctorNotesCard', () => ({ default: () => null }));
vi.mock('@/components/dashboard/PendingConnections', () => ({ default: () => null }));
vi.mock('@/components/dashboard/ConnectedDoctors', () => ({ default: () => null }));
vi.mock('@/components/dashboard/ChartAccessLog', () => ({ default: () => null }));

import Appointments from './Appointments';

const inDays = (d: number, h: number) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0); return t.toISOString(); };
const visit = (id: string, name: string, at: string) => ({
  id, doctor_id: `d-${id}`, scheduled_at: at, status: 'scheduled', consultation_type: 'video', duration: 30,
  payment_status: 'paid', notes: null, doctor_name: name, doctor_title: 'Dr.', doctor_specialties: ['Gynaecology'],
  doctor_avatar_url: null, doctor_verified: true,
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    appointments: [visit('a1', 'Muster', inDays(3, 10)), visit('a2', 'Keller', inDays(10, 14))],
  }), { status: 200 })));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Visits: each visit\'s buttons say which visit', () => {
  it('Reschedule and Cancel name the doctor and the time, starting with the visible word', async () => {
    const { container } = render(<MemoryRouter><Appointments /></MemoryRouter>);
    const cancels = await screen.findAllByRole('button', { name: /^Cancel visit with Dr\. / });
    expect(cancels.map(b => b.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/^Cancel visit with Dr\. Muster, .+ at \d{1,2}:\d{2}$/),
      expect.stringMatching(/^Cancel visit with Dr\. Keller, .+ at \d{1,2}:\d{2}$/),
    ]);
    expect(screen.getAllByRole('button', { name: /^Reschedule visit with Dr\. / })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Add to calendar: visit with Dr\. / })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: /^Prep sheet: visit with Dr\. / })).toHaveLength(2);
    for (const b of [...cancels, ...screen.getAllByRole('button', { name: /^Reschedule/ })]) expect(b).toHaveClass('tap-target');
    expect(await axeViolations(container)).toEqual([]);
  });
});
