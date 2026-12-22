// QA 2026-12-21 (postpartum), medical review round: help numbers, tel:
// links, same-day mental-state and mastitis flags, lochia and vitamin D text.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { format, subDays } from 'date-fns';

const h = vi.hoisted(() => ({ toast: vi.fn(), user: { id: 'u1' }, signals: [] as Array<Record<string, unknown>> }));
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain; chain.order = () => chain; chain.limit = () => chain; chain.eq = () => chain; chain.gte = () => chain;
      chain.insert = () => chain; chain.update = () => chain;
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === 'daily_health_signals' ? h.signals : [], error: null }).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));
vi.mock('./BabyTracker', () => ({ default: () => null }));
vi.mock('./PostpartumPelvicFloor', () => ({ default: () => null }));

import { POSTPARTUM_HEAVY_BLEEDING_LINE } from '@/lib/helpNumbers';
import PostpartumDashboard from './PostpartumDashboard';
import EpdsScreener from './EpdsScreener';
import PostpartumRecoveryCheckin from './PostpartumRecoveryCheckin';
import PostpartumLochiaCard from './PostpartumLochiaCard';
import PostpartumNutrition from './PostpartumNutrition';

beforeEach(() => { localStorage.clear(); h.toast.mockReset(); h.signals = []; });

const tel = (root: HTMLElement, n: string) => within(root).getAllByRole('link').find(a => a.getAttribute('href') === `tel:${n}`);

describe('review #1-#4 Quick mood check-in', () => {
  const open = async () => {
    localStorage.setItem('womanie_postpartum_birth_u1', format(subDays(new Date(), 20), 'yyyy-MM-dd'));
    render(<PostpartumDashboard />);
    // The weekly check-in on the same page lists the same red flags: look inside the mood card.
    return within((await screen.findByText('Quick mood check-in')).parentElement as HTMLElement);
  };
  it('harm line: not judged, help works, unsafe now -> 144, English 143 line, all tappable', async () => {
    const card = await open();
    const help = card.getByText(/Thoughts of harming yourself or your baby/);
    expect(help.textContent).toMatch(/You will not be judged\. Help works\./);
    expect(help.textContent).toMatch(/if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144\./);
    expect(help.textContent).toMatch(/0800 143 000/);
    expect(help.textContent).toMatch(/6.11 pm/);
    expect(tel(help, '143')).toBeTruthy();
    expect(tel(help, '144')).toBeTruthy();
    expect(tel(help, '+41800143000')).toBeTruthy();
  });
  it('a same-day line for a sudden change in mental state / feeling cut off from the baby; the two-week list keeps ordinary scary thoughts', async () => {
    const card = await open();
    const line = card.getByText(/A sudden change in how you think or feel/);
    expect(line.textContent).toBe('A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. If you cannot reach your doctor, go to a hospital emergency department. If you or your baby may be in danger, call 144.');
    expect(card.getByText(/Feeling cut off or estranged from your baby/).textContent).toMatch(/midwife or doctor today/);
    expect(tel(line, '144')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Signs to watch for more than two weeks' });
    expect(within(list).queryByText(/bonding|cut off|estrang/i)).toBeNull();
    expect(within(list).getByText('Scary or unwanted thoughts about the baby (if they are about harming your baby, see below)')).toBeInTheDocument();
  });
});

describe('review #3/#4 EPDS: English 143 line and tappable numbers', () => {
  it('item 10 result, toast and footer', () => {
    render(<EpdsScreener mode="postpartum" />);
    const footer = screen.getByText(/If you're in crisis/);
    expect(footer.textContent).toMatch(/0800 143 000/);
    expect(tel(footer, '143') && tel(footer, '144') && tel(footer, '+41800143000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    screen.getAllByRole('group').forEach((g, i) => {
      const b = within(g).getAllByRole('button');
      fireEvent.click(i === 9 ? b[2] : b[0]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Score it' }));
    const toast = h.toast.mock.calls.at(-1)?.[0] as { description: string };
    expect(toast.description).toMatch(/0800 143 000/);
    const msg = screen.getByText(/thoughts of harming yourself have come up/);
    expect(msg.textContent).toMatch(/0800 143 000/);
    expect(tel(msg, '143') && tel(msg, '144') && tel(msg, '+41800143000')).toBeTruthy();
  });
});

describe('review #1/#6 weekly check-in: same-day flags', () => {
  const birth = new Date(2026, 10, 1);
  const now = new Date(2026, 10, 10);
  it('mastitis alone: "Call your midwife or doctor today.", no 144 headline', () => {
    render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Breast redness/ }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner).toHaveTextContent('Call your midwife or doctor today.');
    expect(banner).not.toHaveTextContent('Call your doctor or 144 now.');
  });
  it('psychosis alone: its own doctor-now headline, not the midwife-today one', () => {
    render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /A sudden change in how you think or feel/ }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner).toHaveTextContent('Call your doctor now for a same-day assessment; 144 if anyone may be in danger.');
    expect(banner).not.toHaveTextContent('Call your midwife or doctor today.');
  });
  it('mental state + heavy bleeding: the call-now headline wins', () => {
    render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /A sudden change in how you think or feel/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Heavy bleeding/ }));
    expect(screen.getByTestId('recovery-urgent')).toHaveTextContent('Call your doctor or 144 now.');
  });
});

describe('review #5/#8 lochia card', () => {
  it('"still bright red" asks for a call today; the birth day reads Day 0', async () => {
    const birth = new Date(); birth.setHours(0, 0, 0, 0); birth.setDate(birth.getDate() - 20);
    h.signals = [14, 15, 16, 17, 18, 19, 20].map(n => {
      const d = new Date(birth); d.setDate(d.getDate() + n);
      return { signal_date: format(d, 'yyyy-MM-dd'), notes: 'Lochia: heavy-red' };
    });
    render(<PostpartumLochiaCard birthDate={birth} />);
    expect(await screen.findByText(/still bright red past week 2/)).toHaveTextContent('Call your midwife or doctor today.');
    expect(screen.getByRole('img', { name: new RegExp(`^Day 0 \\(`) })).toBeInTheDocument();
  });
  it('"still bright red" also carries the shared heavy-bleeding 144 line, tappable (review of 06726ad6)', async () => {
    const birth = new Date(); birth.setHours(0, 0, 0, 0); birth.setDate(birth.getDate() - 20);
    h.signals = [14, 15, 16, 17, 18, 19, 20].map(n => {
      const d = new Date(birth); d.setDate(d.getDate() + n);
      return { signal_date: format(d, 'yyyy-MM-dd'), notes: 'Lochia: heavy-red' };
    });
    render(<PostpartumLochiaCard birthDate={birth} />);
    const p = await screen.findByText(/still bright red past week 2/);
    expect(p.textContent).toContain(POSTPARTUM_HEAVY_BLEEDING_LINE);
    expect(tel(p, '144')).toBeTruthy();
  });
});

describe('review #7 vitamin D', () => {
  it('no "supplement is the most reliable path"; ask the doctor or pharmacist; 600 IU stays', () => {
    render(<PostpartumNutrition weeksPostpartum={10} />);
    expect(screen.queryByText(/most reliable path/)).toBeNull();
    expect(screen.getByText(/food alone rarely covers it; ask your doctor or pharmacist whether you need a supplement/i)).toBeInTheDocument();
    expect(screen.getByText(/600 IU\/day/)).toBeInTheDocument();
  });
});
