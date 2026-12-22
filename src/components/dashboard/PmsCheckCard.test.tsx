import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

let signals: Array<{ signal_date: string; mood: string[] | null }> = [];
let periods: Array<{ period_start_date: string }> = [];
function query(table: string) {
  const result = () => (table === 'daily_health_signals' ? { data: signals, error: null } : { data: periods, error: null });
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'gte', 'order', 'limit']) q[k] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: (t: string) => query(t) } }));

import PmsCheckCard from './PmsCheckCard';
import { INTERFERENCE, SYMPTOMS } from '@/lib/pmsCheck';

const ui = (mode: Parameters<typeof PmsCheckCard>[0]['mode'] = 'menstrual-cycle') => (
  <MemoryRouter><PmsCheckCard mode={mode} /></MemoryRouter>
);

function answer(text: string, level: string) {
  fireEvent.click(within(screen.getByRole('radiogroup', { name: text })).getByRole('radio', { name: level }));
}

describe('PmsCheckCard', () => {
  beforeEach(() => {
    localStorage.clear();
    signals = [];
    periods = [];
  });

  it('is not shown in pregnancy', async () => {
    const { container } = render(ui('pregnancy'));
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('without enough log, explains the two-cycle mood log', async () => {
    render(ui());
    await act(async () => {});
    expect(screen.getByText(/Log your mood every day for two cycles/)).toBeInTheDocument();
  });

  it('PSST: a PMDD-pattern answer set shows the result, saves it and offers questions and the crisis lines', async () => {
    render(ui());
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Take the check/ }));
    for (const q of [...SYMPTOMS, ...INTERFERENCE]) answer(q.text, 'Not at all');
    expect(screen.getByRole('button', { name: 'See my result' })).toBeEnabled();
    answer('Low mood or hopelessness', 'Severe');
    answer('Tiredness or lack of energy', 'Moderate');
    answer('Difficulty concentrating', 'Moderate');
    answer('Trouble sleeping', 'Moderate');
    answer('Your social life', 'Severe');
    fireEvent.click(screen.getByRole('button', { name: 'See my result' }));
    expect(screen.getByText('Your answers match the PMDD pattern of this screening')).toBeInTheDocument();
    expect(screen.getByText(/A screening is not a diagnosis/)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Die Dargebotene Hand on 143, day and night/);
    expect(document.querySelector('a[href="tel:143"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Add questions for my next visit/ })).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem('womanie_pms_check_u1')!);
    expect(saved).toHaveLength(1);
    expect(saved[0].result).toBe('pmdd');
  });

  it('cannot submit until all 19 are answered', async () => {
    render(ui());
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Take the check/ }));
    answer('Anger or irritability', 'Mild');
    expect(screen.getByRole('button', { name: 'See my result' })).toBeDisabled();
    expect(screen.getByText('1 of 19 answered')).toBeInTheDocument();
  });

  it('shows her mood log pattern week before vs week after', async () => {
    periods = [{ period_start_date: '2026-11-26' }, { period_start_date: '2026-10-29' }, { period_start_date: '2026-10-01' }];
    const days = (m: number, from: number, to: number, mood: string[]) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({ signal_date: `2026-${m}-${String(from + i).padStart(2, '0')}`, mood }));
    signals = [...days(10, 4, 10, ['calm']), ...days(10, 22, 28, ['irritable']), ...days(11, 1, 7, ['happy']), ...days(11, 19, 25, ['sad'])];
    render(ui());
    await act(async () => {});
    expect(screen.getByTestId('pms-mood-pattern').textContent).toMatch(/100%.*week before your period.*0%/);
    expect(screen.getByText(/clearly harder in the week before your period/)).toBeInTheDocument();
  });
});
