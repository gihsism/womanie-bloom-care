import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10, offline: Home said "Good morning, there" and "Log your
// last period to start tracking" to a user with a period logged.

const state = vi.hoisted(() => ({
  mode: 'menstrual-cycle' as string | null,
  profile: null as { full_name: string } | null,
  periodFailed: false,
  profileFailed: false,
  retry: () => {},
  signals: {} as Record<string, unknown>,
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', name: 'Anna Muster' }, loading: false }) }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));
vi.mock('@/hooks/useStageProfile', () => ({
  useStageProfile: () => ({
    selectedMode: state.mode,
    profile: state.profile,
    periodData: null,
    periodFailed: state.periodFailed,
    profileFailed: state.profileFailed,
    retry: state.retry,
    pregnancyDueDate: null,
    ivfStartDate: null,
    ivfPhase: null,
    weeksPregnant: null,
  }),
}));
vi.mock('@/hooks/useCycleModel', () => ({ useCycleModel: () => ({ loaded: true, periodRecords: [], prediction: { periodFromOvulation: false } }) }));
vi.mock('@/hooks/useTodaySignals', () => ({ useTodaySignals: () => state.signals }));
vi.mock('@/components/dashboard/ModeHeroStat', () => ({ default: () => <section>Log your last period to start tracking</section> }));
vi.mock('@/components/dashboard/LogSheet', () => ({ default: () => null }));

import PatientDashboard from './PatientDashboard';

const home = () => render(<MemoryRouter><PatientDashboard /></MemoryRouter>);

beforeEach(() => {
  state.mode = 'menstrual-cycle'; state.profile = null; state.periodFailed = false; state.profileFailed = false; state.retry = () => {}; state.signals = {};
});

describe('Home when her data cannot be loaded', () => {
  it('cycle stage, last period not loaded: says so instead of "Log your last period"', async () => {
    state.periodFailed = true;
    home();
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your cycle just now");
    expect(screen.queryByText(/Log your last period/)).toBeNull();
  });

  it('greets her by her account name while the profile is missing', async () => {
    state.periodFailed = true;
    home();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/, Anna$/);
  });

  it('a real empty account still gets "Log your last period"', async () => {
    home();
    expect(await screen.findByText('Log your last period to start tracking')).toBeInTheDocument();
  });

  it('stage unknown (profile not loaded): "couldn\'t load your Home" with Try again', () => {
    state.mode = null; state.profileFailed = true;
    const retry = vi.fn(); state.retry = retry;
    home();
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load your Home just now");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });

  it("Today rows not loaded: no \"Nothing needs you today\" (QA 2026-12-22)", async () => {
    state.signals = { loadState: 'failed' };
    home();
    expect(await screen.findByText(/We couldn't check what's due today/)).toBeInTheDocument();
    expect(screen.queryByText('Nothing needs you today')).toBeNull();
  });
});
