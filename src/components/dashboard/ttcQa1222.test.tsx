// QA 2026-12-22, trying to conceive: the screens behind each fix
// (docs/qa-2026-12-22-trying-to-conceive.md). Every test here failed on
// the code before the fix.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { format, subDays } from 'date-fns';

const rows: Record<string, unknown[]> = {};
const health = { loaded: true, age: 33 as number | null, amhAssessment: null as unknown };

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/integrations/db/client', () => {
  // Any chain (.select().eq().order().limit()...) resolves to the table's rows.
  const chain = (table: string): unknown => new Proxy(() => {}, {
    get: (_t, k) => (k === 'then'
      ? (res: (v: unknown) => void) => res({ data: rows[table] ?? [], error: null })
      : () => chain(table)),
  });
  return { db: { from: (t: string) => chain(t) } };
});
vi.mock('@/hooks/useUserHealthContext', () => ({ useUserHealthContext: () => health }));

import PeriodLateCard from './PeriodLateCard';
import FertilityOutlookCard from './FertilityOutlookCard';
import CyclePhaseNutrition from './CyclePhaseNutrition';
import PMSForecastCard from './PMSForecastCard';
import TtcDoctorCard from './TtcDoctorCard';
import { assessAmh } from '@/lib/hormone-reference';

const day = (n: number) => format(subDays(new Date(), n), 'yyyy-MM-dd');
/** Period starts `len` days apart, the latest `latestAgo` days ago. */
const periods = (len: number, count: number, latestAgo: number) =>
  Array.from({ length: count }, (_, i) => ({ period_start_date: day(latestAgo + i * len), cycle_length: len }));

beforeEach(() => {
  for (const k of Object.keys(rows)) delete rows[k];
  health.age = 33;
  health.amhAssessment = null;
  localStorage.clear();
});

describe('#1 period late: ectopic / miscarriage red flags with triage', () => {
  it('names the one-sided pain, shoulder-tip and bleeding signs as "today" and the emergencies as 144 (tappable)', () => {
    render(<PeriodLateCard userId="u1" mode="conception" periodDaysUntil={-6} lastPeriodStart={new Date(2026, 10, 1)} onLog={() => {}} />);
    const card = screen.getByTestId('period-late-card');
    expect(card.textContent).toMatch(/pain low down on one side of your tummy, pain in the tip of your shoulder/);
    expect(card.textContent).toMatch(/contact your doctor or gynaecologist today/);
    expect(card.textContent).toMatch(/ectopic pregnancy/);
    expect(card.textContent).toMatch(/Call 144 straight away with sudden or severe tummy pain/);
    expect(card.querySelector('a[href="tel:144"]')).not.toBeNull();
    expect(card.textContent).not.toMatch(/get medical help straight away/);
  });
});

describe('#2 alcohol and caffeine on the trying-to-conceive stage', () => {
  it('luteal-phase food tips: no alcohol and 200 mg caffeine, not "reduce if you are sensitive"', async () => {
    rows.period_tracking = periods(28, 1, 19); // cycle day 20 of 28: luteal
    render(<CyclePhaseNutrition mode="conception" />);
    expect(await screen.findByText(/Luteal phase/)).toBeInTheDocument();
    expect(screen.getByText(/no alcohol is the safest choice, as you could already be pregnant/)).toBeInTheDocument();
    expect(screen.getByText(/200 mg a day at most/)).toBeInTheDocument();
    expect(screen.queryByText(/Reduce caffeine \+ alcohol/)).toBeNull();
  });

  it('period tracking keeps its own tip', async () => {
    rows.period_tracking = periods(28, 1, 19);
    render(<CyclePhaseNutrition mode="menstrual-cycle" />);
    expect(await screen.findByText(/Reduce caffeine \+ alcohol/)).toBeInTheDocument();
  });

  it('PMS prep tips on the trying-to-conceive stage', async () => {
    rows.period_tracking = periods(28, 3, 24); // 4 days to the next period: PMS window
    render(<PMSForecastCard mode="conception" />);
    expect(await screen.findByText(/no alcohol is the safest choice/)).toBeInTheDocument();
    expect(screen.queryByText(/Reduce caffeine \+ alcohol/)).toBeNull();
  });
});

describe('#4 fertility outlook: AMH is not a natural-fertility test (ASRM 2020)', () => {
  it('a low AMH alone does not produce a "concern" bottom line, and no yearly AMH retest', async () => {
    health.age = 33;
    health.amhAssessment = assessAmh(0.3, 33);
    rows.period_tracking = periods(28, 4, 10);
    render(<MemoryRouter><FertilityOutlookCard mode="conception" /></MemoryRouter>);
    expect(await screen.findByText(/does not predict your chance of getting pregnant naturally/)).toBeInTheDocument();
    expect(screen.queryByText(/meaningful concern/)).toBeNull();
    expect(screen.queryByText(/reason for a fertility check-up/)).toBeNull();
    expect(screen.queryByText(/retest AMH/i)).toBeNull();
    expect(screen.getByText(/Your age and cycles look favourable/)).toBeInTheDocument();
  });

  it('no AMH: does not ask her to upload one', async () => {
    rows.period_tracking = periods(28, 4, 10);
    render(<MemoryRouter><FertilityOutlookCard mode="conception" /></MemoryRouter>);
    expect(await screen.findByText(/Not needed to try for a baby/)).toBeInTheDocument();
    expect(screen.queryByText(/Upload a recent AMH/)).toBeNull();
  });
});

describe('#5 fertility outlook: age 40 matches the "Trying since" rule', () => {
  it('40 asks for an early check-up', async () => {
    health.age = 40;
    rows.period_tracking = periods(28, 4, 10);
    render(<MemoryRouter><FertilityOutlookCard mode="conception" /></MemoryRouter>);
    expect(await screen.findByText(/From 40, doctors suggest a fertility check-up early on/)).toBeInTheDocument();
    expect(screen.getByText(/reason for a fertility check-up/)).toBeInTheDocument();
  });
});

describe('#6 fertility outlook: long cycles flagged (ASRM 2026: <25 or >35 days)', () => {
  it('regular 40-day cycles are a reason to see a doctor without waiting', async () => {
    rows.period_tracking = periods(40, 4, 10);
    render(<MemoryRouter><FertilityOutlookCard mode="conception" /></MemoryRouter>);
    expect(await screen.findByText(/Your recent cycles average 40 days/)).toBeInTheDocument();
    expect(screen.getByText(/reason for a fertility check-up/)).toBeInTheDocument();
  });
});

describe('#7 "Trying since": see a doctor without waiting (ASRM 2026 list)', () => {
  it('names cycle lengths, miscarriages and cancer treatment', () => {
    render(<MemoryRouter><TtcDoctorCard /></MemoryRouter>);
    const t = screen.getByTestId('ttc-doctor-card').textContent ?? '';
    expect(t).toMatch(/shorter than 25 or longer than 35 days/);
    expect(t).toMatch(/two or more miscarriages/);
    expect(t).toMatch(/chemotherapy or radiotherapy/);
  });
});
