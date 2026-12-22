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

// Medical review of f7ef51f9 (PASS WITH FIXES), 2026-12-22.
import { recentWarningKind } from '@/lib/ivfJourney';
import { todayItems, IVF_EMERGENCY_ROW } from '@/lib/todayItems';
import { IVF_144_LINE, IVF_CLINIC_NOW_LINE, IVF_MISSED_DOSE_LINE } from '@/lib/ivfRedFlags';
import { IVF_LIFESTYLE_TIP } from '@/lib/ivfLifestyle';
import IvfWarningSignsCard from './IvfWarningSignsCard';

describe('review fixes', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const e = (s: string) => ({ occurred_at: '2026-12-20T09:00:00Z', data: { symptoms: [s] } });

  it('MUST 1: a 144 sign gives Home the 144 row, a clinic sign the clinic row', () => {
    for (const s of ['Short of breath', 'Chest pain', 'Heavy bleeding', 'Heavy bleeding (soaking a pad)']) expect(recentWarningKind([e(s)], now)).toBe('emergency');
    expect(recentWarningKind([e('Fever or chills'), e('Chest pain')], now)).toBe('emergency');
    expect(recentWarningKind([e('Vomiting')], now)).toBe('clinic');
    const row = (kind: 'emergency' | 'clinic') => todayItems('ivf', { ivfWarningSign: true, ivfWarningKind: kind } as never).find(i => i.id === 'ivf-warning')!.label;
    expect(row('emergency')).toBe(IVF_EMERGENCY_ROW);
    expect(IVF_EMERGENCY_ROW).toMatch(/if it is still happening, call 144 now/);
    expect(row('clinic')).toBe('You logged a warning sign: call your clinic now');
  });

  it('MUST 2: smoking wording follows NG257 1.7.1-1.7.2', () => {
    expect(IVF_LIFESTYLE_TIP).toMatch(/stop smoking: it is likely to lower your fertility, and breathing in other people's smoke can too\./);
    expect(IVF_LIFESTYLE_TIP).not.toMatch(/chance of IVF working/);
  });

  it('MUST 3: heavy bleeding uses the NHS pad wording, still 144', () => {
    expect(IVF_144_LINE).toMatch(/bleed heavily \(soaking a pad soon after putting it on\)/);
    expect(IVF_144_LINE).toMatch(/^Call 144/);
  });

  it('MUST 4 + d: draws under about 40 h or over about 96 h apart are not compared', () => {
    const d = (date: string, time: string, value: number) => ({ date, time, value });
    const close = readBeta([d('2026-12-10', '08:00', 100), d('2026-12-11', '14:00', 200)])!;
    expect(close.kind).toBe('tooClose');
    expect(close.detail).toMatch(/less than about 2 days apart/);
    expect(readBeta([d('2026-12-10', '08:00', 100), d('2026-12-15', '08:00', 400)])!.kind).toBe('tooFar');
    expect(readBeta([d('2026-12-10', '08:00', 100), d('2026-12-12', '00:00', 200)])!.kind).toBe('rising');
  });

  it('e + f: booster note; a falling result names the 24-hour review if the later test is positive', () => {
    seedBeta([{ date: '2026-12-10', time: '08:00', value: 120 }, { date: '2026-12-12', time: '08:00', value: 40 }]);
    render(<BetaHcgTracker ivfPhase="beta" />);
    expect(document.body.textContent).toMatch(/If that test is still positive, contact your clinic within 24 hours/);
    expect(screen.getByTestId('beta-booster').textContent).toMatch(/hCG injections after the transfer/);
  });

  it('a + b + c: dose wording, "if it has one", paracetamol line', () => {
    expect(IVF_MISSED_DOSE_LINE).toMatch(/a dose \(injection, tablet or pessary\)/);
    expect(IVF_CLINIC_NOW_LINE).toMatch(/on its emergency number if it has one/);
    render(<IvfWarningSignsCard phase="tww" />);
    expect(screen.getByTestId('ivf-pain-relief').textContent).toMatch(/paracetamol is usually used; ask your clinic before taking ibuprofen/);
  });

  it('g: a frozen transfer keeps 144 and clots but drops the OHSS sentence', () => {
    render(<IvfWarningSignsCard phase="tww" frozen />);
    const card = screen.getByTestId('ivf-warning-signs');
    expect(card.textContent).not.toMatch(/OHSS/);
    expect(card.textContent).not.toMatch(/after the egg retrieval/);
    expect(card.textContent).toMatch(/painful, swollen calf or leg/);
    expect(card.textContent).toMatch(/early-pregnancy signs/);
  });
});
