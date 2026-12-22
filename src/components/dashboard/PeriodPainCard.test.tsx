import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const auth = { user: { id: 'u1' } };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));

let signals: Array<{ signal_date: string; notes: string | null }> = [];
let periods: Array<{ period_start_date: string }> = [];
let savedQuestions: unknown = null;
const upserts: Array<Record<string, unknown>> = [];

// A chainable stand-in for the db query builder: every filter returns the
// same object; awaiting it (or maybeSingle) answers for the table.
function query(table: string) {
  const result = () => {
    if (table === 'daily_health_signals') return { data: signals, error: null };
    if (table === 'period_tracking') return { data: periods, error: null };
    return { data: savedQuestions === null ? null : { questions: savedQuestions }, error: null };
  };
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'gte', 'order', 'limit']) q[k] = () => q;
  q.maybeSingle = async () => result();
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
  q.upsert = async (row: Record<string, unknown>) => { upserts.push(row); return { error: null }; };
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: (t: string) => query(t) } }));

import PeriodPainCard from './PeriodPainCard';
import { appendVisitQuestions, parseAppendRequest } from '../../../api/_lib/visit-questions-append';
import { memoryVisitQuestionsStore } from '../../../api/_lib/visit-questions-memory-store';

// No visit booked; the save (POST /api/me/visit-questions) runs the real
// server merge on an empty store and is recorded as the row it wrote.
async function api(url: string, init?: { body?: string }) {
  if (url === '/api/me/visit-questions') {
    const req = parseAppendRequest(JSON.parse(String(init?.body)));
    const m = memoryVisitQuestionsStore();
    const r = req ? await appendVisitQuestions(m.store, 'u1', req) : { ok: false as const };
    if (r.ok && r.changed) upserts.push({ appointment_id: req!.appointmentId, questions: JSON.stringify(r.list) });
    return { ok: r.ok, json: async () => r };
  }
  return { ok: true, json: async () => ({ appointments: [] }) };
}

describe('PeriodPainCard', () => {
  beforeEach(() => {
    signals = [];
    periods = [];
    savedQuestions = null;
    upserts.length = 0;
    vi.stubGlobal('fetch', vi.fn(api));
  });

  it('hides until a pain score is logged', async () => {
    signals = [{ signal_date: '2026-11-02', notes: 'Flow: heavy' }];
    const { container } = render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('hides on stages without periods', async () => {
    signals = [{ signal_date: '2026-11-02', notes: 'Pain: 8/10' }];
    const { container } = render(<PeriodPainCard mode="pregnancy" />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the worst pain per period and suggests the gynaecologist after two severe periods', async () => {
    periods = [{ period_start_date: '2026-11-01' }, { period_start_date: '2026-10-04' }];
    signals = [
      { signal_date: '2026-11-02', notes: 'Pain: 8/10. Pain limited activities' },
      { signal_date: '2026-10-05', notes: 'Pain: 7/10' },
    ];
    render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    expect(screen.getByText('8/10, severe')).toBeInTheDocument();
    expect(screen.getByText('7/10, severe')).toBeInTheDocument();
    expect(screen.getByText('Kept you from your usual things on 1 day')).toBeInTheDocument();
    expect(screen.getByText('Worth raising with your gynaecologist')).toBeInTheDocument();
  });

  it('mild pain: no nudge, just the keep-logging line', async () => {
    periods = [{ period_start_date: '2026-11-01' }];
    signals = [{ signal_date: '2026-11-01', notes: 'Pain: 3/10' }];
    render(<PeriodPainCard mode="contraception" />);
    await act(async () => {});
    expect(screen.getByText('3/10, mild')).toBeInTheDocument();
    expect(screen.queryByText('Worth raising with your gynaecologist')).not.toBeInTheDocument();
  });

  it('adds the questions to Questions to bring without a booked visit', async () => {
    periods = [{ period_start_date: '2026-11-01' }];
    signals = [{ signal_date: '2026-11-01', notes: 'Pain: 8/10' }];
    render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Add questions for my next visit/ })); });
    expect(upserts).toHaveLength(1);
    expect(upserts[0].appointment_id).toBe('unscheduled');
    const list = JSON.parse(upserts[0].questions as string) as Array<{ id: string; text: string }>;
    expect(list.map(q => q.id)).toEqual(['pain:severe', 'pain:painkillers']);
    expect(list[0].text).toContain('8/10 in my last period');
    expect(screen.getByText('Added 2 questions to Questions to bring.')).toBeInTheDocument();
  });

  it('shows heavy-period signs per period and the conversation nudge after two such periods', async () => {
    periods = [{ period_start_date: '2026-11-01' }, { period_start_date: '2026-10-04' }];
    signals = [
      { signal_date: '2026-11-01', notes: 'Flow: heavy. Soaked through in 2h' },
      { signal_date: '2026-10-04', notes: 'Flow: heavy. Clots 2.5cm+' },
    ];
    render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    expect(screen.getByText('Heavy period signs')).toBeInTheDocument();
    expect(screen.getByText('soaking through within 2 hours')).toBeInTheDocument();
    expect(screen.getByText('clots of 2.5 cm or more')).toBeInTheDocument();
    expect(screen.getByText('Heavy periods are worth a conversation')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Add questions for my next visit/ })); });
    const list = JSON.parse(upserts[0].questions as string) as Array<{ id: string }>;
    expect(list.map(q => q.id)).toEqual(['bleeding:signs', 'bleeding:iron', 'bleeding:options']);
  });

  it('flow days alone do not show the card', async () => {
    periods = [{ period_start_date: '2026-11-01' }];
    signals = [{ signal_date: '2026-11-01', notes: 'Flow: heavy' }];
    const { container } = render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('bleeding after sex shows "Bleeding outside your period" with a doctor suggestion and screening question', async () => {
    const d = new Date(); d.setDate(d.getDate() - 10);
    const iso = d.toISOString().slice(0, 10);
    periods = [{ period_start_date: '2020-01-01' }];
    signals = [{ signal_date: iso, notes: 'Bleeding after sex' }];
    render(<PeriodPainCard mode="contraception" />);
    await act(async () => {});
    expect(screen.getByText('Bleeding outside your period')).toBeInTheDocument();
    expect(screen.getByText('Worth getting checked')).toBeInTheDocument();
    expect(screen.getByText(/Spotting is common in the first 3 months/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Add questions for my next visit/ })); });
    const list = JSON.parse(upserts[0].questions as string) as Array<{ id: string }>;
    expect(list.map(q => q.id)).toEqual(['bleed:after-sex', 'bleed:screening']);
  });

  it('"Before first period": no sex-related wording and no cervical-screening question', async () => {
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    periods = [{ period_start_date: '2020-01-01' }];
    signals = [
      { signal_date: day(40), notes: 'Flow: spotting' },
      { signal_date: day(10), notes: 'Flow: spotting' },
    ];
    const { container } = render(<PeriodPainCard mode="pre-menstrual" />);
    await act(async () => {});
    expect(screen.getByTestId('unexpected-bleeding')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/sex|cervical/i);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Add questions for my next visit/ })); });
    const list = JSON.parse(upserts[0].questions as string) as Array<{ id: string }>;
    expect(list.map(q => q.id)).not.toContain('bleed:screening');
    expect(list.map(q => q.id)).toContain('bleed:between');
  });
});
