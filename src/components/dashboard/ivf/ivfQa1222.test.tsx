// QA 2026-12-22, IVF: the screens and rules behind each fix
// (docs/qa-2026-12-22-ivf.md). The rendered tests failed on the code
// before the fix.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/integrations/db/client', () => {
  const chain = (): unknown => new Proxy(() => {}, {
    get: (_t, k) => (k === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : () => chain()),
  });
  return { db: { from: () => chain() } };
});
vi.mock('@/hooks/useLifeEvents', () => ({ useLifeEvents: () => ({ events: [], add: vi.fn(async () => true), error: null }) }));
vi.mock('@/lib/push', () => ({
  fetchPushConfig: async () => ({ enabled: false }), pushSupport: () => 'unsupported', readPushEnv: () => ({}),
  currentSubscription: async () => null, serverPushState: async () => null, updatePushPrefs: async () => true,
}));

import IVFTracker from '../IVFTracker';
import BetaHcgTracker from '../BetaHcgTracker';
import TwoWeekWaitCard from './TwoWeekWaitCard';
import TriggerShotTimer from './TriggerShotTimer';
import IVFNutrition from '../IVFNutrition';
import { IVF_PHASES } from '../ivfPhases';
import { EMPTY_IVF_PLAN, recentWarningSign, zonedTimeToUtc, type IvfPlan } from '@/lib/ivfJourney';
import { change48, readBeta } from '@/lib/betaHcg';

const Z = 'Europe/Zurich';
const seedBeta = (draws: Array<{ date: string; time: string | null; value: number }>) =>
  localStorage.setItem('womanie_beta_hcg_u1', JSON.stringify(draws));

beforeEach(() => { localStorage.clear(); });

describe('#1 beta hCG: NICE NG126 1.8 thresholds, falling result no longer green', () => {
  it('a falling result says "Falling" and "contact your clinic", not "Positive" (old card: green "Positive — single draw")', () => {
    seedBeta([{ date: '2026-12-10', time: '08:00', value: 120 }, { date: '2026-12-12', time: '08:00', value: 40 }]);
    render(<BetaHcgTracker ivfPhase="beta" />);
    expect(screen.getByText('Falling')).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/contact your clinic/);
    expect(document.body.textContent).not.toMatch(/Positive/);
    expect(screen.getByTestId('beta-support').textContent).toMatch(/143, day and night/);
  });

  it('a 50% rise in 48 h (doubling about 82 h) asks for a clinic check today; the old card said "Slower than typical … keep monitoring"', () => {
    seedBeta([{ date: '2026-12-10', time: '08:00', value: 100 }, { date: '2026-12-12', time: '08:00', value: 150 }]);
    render(<BetaHcgTracker ivfPhase="beta" />);
    expect(screen.getByText('Rising slowly')).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/contact your clinic today/);
  });

  it('two results on the same day are not compared (old card: "Doubling normally", 0 h)', () => {
    seedBeta([{ date: '2026-12-12', time: '08:00', value: 100 }, { date: '2026-12-12', time: '09:00', value: 130 }]);
    render(<BetaHcgTracker ivfPhase="beta" />);
    expect(screen.getByText('Too close to compare')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Doubling normally/);
  });

  it('a good rise still warns that an ectopic pregnancy is not ruled out, and shows the early-pregnancy red flags with 144 first', () => {
    seedBeta([{ date: '2026-12-10', time: '08:00', value: 100 }, { date: '2026-12-12', time: '08:00', value: 210 }]);
    render(<BetaHcgTracker ivfPhase="beta" />);
    expect(screen.getByText('Rising')).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/does not rule out an ectopic pregnancy/);
    const flags = screen.getByTestId('beta-red-flags');
    expect(flags.querySelector('a[href="tel:144"]')).not.toBeNull();
    expect(flags.textContent).toMatch(/pain in the tip of your shoulder/);
    expect(flags.textContent).toMatch(/fertility clinic or gynaecologist today, even if your hCG is rising/);
    expect(flags.textContent!.indexOf('144')).toBeLessThan(flags.textContent!.indexOf('today'));
    expect(document.body.textContent).not.toMatch(/48-72/);
  });

  it('rule: 63% / 50% cut-offs, draws further apart scaled to 48 h', () => {
    const d = (date: string, value: number, time = '08:00') => ({ date, time, value });
    expect(readBeta([d('2026-12-10', 100), d('2026-12-12', 164)])!.kind).toBe('rising');
    expect(readBeta([d('2026-12-10', 100), d('2026-12-12', 162)])!.kind).toBe('unclear');
    expect(readBeta([d('2026-12-10', 100), d('2026-12-12', 51)])!.kind).toBe('unclear');
    expect(readBeta([d('2026-12-10', 100), d('2026-12-12', 49)])!.kind).toBe('falling');
    expect(readBeta([d('2026-12-10', 100), d('2026-12-12', 3)])!.kind).toBe('negative');
    // 96 h, x2 overall = +41% per 48 h: unclear, not "rising".
    expect(change48(d('2026-12-10', 100), d('2026-12-14', 200))).toBeCloseTo(Math.SQRT2 - 1, 5);
    expect(readBeta([d('2026-12-10', 100), d('2026-12-14', 200)])!.kind).toBe('unclear');
  });
});

describe('#2 OHSS / clot / infection warning signs from stimulation to the test, 144 first', () => {
  it('shows in the fertilisation phase (the week after egg retrieval), which had no warning before', () => {
    render(<MemoryRouter><IVFTracker ivfStartDate={new Date(2026, 11, 20)} ivfPhase="fertilization" onSetIVFStart={() => {}} onUpdatePhase={() => {}} /></MemoryRouter>);
    const card = screen.getByTestId('ivf-warning-signs');
    expect(card.querySelector('a[href="tel:144"]')).not.toBeNull();
    expect(card.textContent).toMatch(/short of breath or find breathing hard, have chest pain/);
    expect(card.textContent).toMatch(/painful, swollen calf or leg/);
    expect(card.textContent).toMatch(/fever or chills after the egg retrieval/);
    expect(card.textContent).toMatch(/usually strongest about a week after the egg retrieval/);
    expect(card.textContent!.indexOf('144')).toBeLessThan(card.textContent!.indexOf('Call your clinic now'));
  });

  it('is hidden in the preparation phase', () => {
    render(<MemoryRouter><IVFTracker ivfStartDate={new Date(2026, 11, 20)} ivfPhase="prep" onSetIVFStart={() => {}} onUpdatePhase={() => {}} /></MemoryRouter>);
    expect(screen.queryByTestId('ivf-warning-signs')).toBeNull();
  });

  it('no phase tip sends shortness of breath to the clinic only', () => {
    const all = IVF_PHASES.flatMap(p => p.tips).join(' ');
    expect(all).not.toMatch(/sudden weight gain or shortness of breath: these can be signs of OHSS/);
    expect(IVF_PHASES.find(p => p.key === 'fertilization')!.tips.join(' ')).toMatch(/call 144/);
  });
});

describe('#3 two-week wait: breathing, chest pain, heavy bleeding go to 144; support line', () => {
  const plan: IvfPlan = { ...EMPTY_IVF_PLAN, transfer: '2026-12-15', testDate: '2026-12-26' };
  it('ticking "Short of breath" says call 144 (old card: "Call your clinic now")', () => {
    render(<TwoWeekWaitCard plan={plan} tz={Z} now={zonedTimeToUtc('2026-12-20', '10:00', Z)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Short of breath' }));
    const alert = screen.getByTestId('ivf-tww-warning');
    expect(alert.textContent).toMatch(/Call 144 now/);
    expect(alert.querySelector('a[href="tel:144"]')).not.toBeNull();
  });

  it('ticking "Fever or chills" says call the clinic now, with the emergency-department fallback', () => {
    render(<TwoWeekWaitCard plan={plan} tz={Z} now={zonedTimeToUtc('2026-12-20', '10:00', Z)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fever or chills' }));
    expect(screen.getByTestId('ivf-tww-warning').textContent).toMatch(/Call your clinic now.*go to a hospital emergency department/);
  });

  it('shows the 143 line incl. the English number', () => {
    render(<TwoWeekWaitCard plan={plan} tz={Z} now={zonedTimeToUtc('2026-12-20', '10:00', Z)} />);
    const s = screen.getByTestId('ivf-tww-support');
    expect(s.querySelector('a[href="tel:143"]')).not.toBeNull();
    expect(s.querySelector('a[href="tel:+41800143000"]')).not.toBeNull();
  });

  it('Home still reacts to old and new warning-sign labels', () => {
    const now = new Date('2026-12-20T10:00:00Z');
    const e = (s: string) => ({ occurred_at: '2026-12-20T09:00:00Z', data: { symptoms: [s] } });
    for (const s of ['Heavy bleeding', 'Heavy bleeding (soaking a pad)', 'Chest pain', 'Short of breath', 'Fever or chills']) {
      expect(recentWarningSign([e(s)], now)).toBe(true);
    }
  });
});

describe('#4 missed injection or trigger: call the clinic, no double dose', () => {
  it('trigger timer says what to do if the time is missed', async () => {
    const at = new Date(Date.now() + 5 * 3_600_000).toISOString();
    render(<MemoryRouter><TriggerShotTimer plan={{ ...EMPTY_IVF_PLAN, triggerAt: at, triggerTz: Z }} tz={Z} serverOk onSave={async () => 'saved'} /></MemoryRouter>);
    expect(screen.getByTestId('ivf-trigger-missed').textContent).toMatch(/call your clinic straight away, also at night\. Do not take a second dose/);
  });

  it('stimulation tips include the missed-dose rule', () => {
    expect(IVF_PHASES.find(p => p.key === 'stimulation')!.tips.join(' ')).toMatch(/Do not take a double dose/);
  });
});

describe('#5 caffeine, alcohol, smoking; no unsupported claims', () => {
  it('preparation tip gives the 200 mg limit and the quit line (old: "Reduce caffeine intake")', () => {
    const tips = IVF_PHASES.find(p => p.key === 'prep')!.tips.join(' ');
    expect(tips).not.toMatch(/Reduce caffeine intake/);
    expect(tips).toMatch(/200 mg a day at most/);
    expect(tips).toMatch(/0848 000 181/);
  });

  it('nutrition guide: no "modest evidence" for warm food, no recovery-diet claim, folic acid risk groups, OHSS triage', () => {
    const { container, rerender } = render(<IVFNutrition phase="transfer" />);
    expect(container.textContent).not.toMatch(/modest evidence/);
    expect(container.textContent).toMatch(/no evidence that they help the embryo/);
    expect(container.textContent).toMatch(/4 to 5 mg a day/);
    rerender(<IVFNutrition phase="beta" />);
    expect(container.textContent).not.toMatch(/iron \+ B12 \+ protein for recovery/);
    rerender(<IVFNutrition phase="stimulation" />);
    expect(container.textContent).not.toMatch(/Electrolytes .* if bloating intensifies/);
    expect(container.textContent).toMatch(/call 144/);
  });

  it('lab chip no longer says vitamin D is "Linked to IVF success rates"', () => {
    const src = readFileSync('src/components/dashboard/ModeLabInsights.tsx', 'utf8');
    expect(src).not.toMatch(/Linked to IVF success rates/);
  });
});
