import { lazy, Suspense, useEffect, useState } from 'react';
import { useOnceTrue } from '@/hooks/useOnceTrue';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import DashboardHeader from '@/components/dashboard/DashboardHeader';
import { TodayList, PrimaryButton, MoreForStage, useGo, type SheetKind } from '@/components/dashboard/HomeBlocks';
import PeriodLateCard from '@/components/dashboard/PeriodLateCard';
import { useStageProfile } from '@/hooks/useStageProfile';
import { useTodaySignals } from '@/hooks/useTodaySignals';
import { useCycleModel } from '@/hooks/useCycleModel';
import { periodDaysUntilWithOvulation } from '@/lib/periodLate';
import { rankedTodayItems, primaryActionFor, secondaryActionFor, moreFor } from '@/lib/todayItems';
import { stageLabel } from '@/lib/stageLabels';
import { usePageTitle } from '@/hooks/usePageTitle';
import { LoadFailed } from '@/components/LoadFailed';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { format } from 'date-fns';

// The Log sheet (today's log + medicines) is closed when Home opens, so it
// doesn't hold up the first paint: it downloads just after (see the effect
// below), so the first tap on "Log today" still opens it straight away.
const loadLogSheet = () => import('@/components/dashboard/LogSheet');
const LogSheet = lazy(loadLogSheet);

// One hero per life stage, and she only ever sees hers: each loads on its
// own instead of all seven (body maps, week data, IVF timeline...) coming
// with Home. Until hers has loaded, Home keeps showing its loading skeleton
// (the Suspense below), exactly as while the profile loads, so nothing on
// the page appears in two steps.
const ModeHeroStat = lazy(() => import('@/components/dashboard/ModeHeroStat'));
const PregnancyBodyMap = lazy(() => import('@/components/dashboard/PregnancyBodyMap'));
const BabyBodyMap = lazy(() => import('@/components/dashboard/BabyBodyMap'));
const CycleDialHero = lazy(() => import('@/components/dashboard/CycleDialHero'));
const PillRingHero = lazy(() => import('@/components/dashboard/PillRingHero'));
const MenopauseBodyMap = lazy(() => import('@/components/dashboard/MenopauseBodyMap'));
const IVFTimelineHero = lazy(() => import('@/components/dashboard/IVFTimelineHero'));

// Her last period could not be loaded (offline, dead zone): say so instead
// of "Log your last period to start tracking". Home heroes carry no buttons
// of their own; it loads again by itself once she is back online.
function CycleLoadFailedHero() {
  return (
    <section className="mb-6" aria-label="Your cycle at a glance">
      <p className="label-mono">{format(new Date(), WEEKDAY_DAY_MONTH_FMT)}</p>
      <h2 className="font-display text-[38px] leading-[1.02] font-normal mt-1">Your cycle</h2>
      <p className="mt-1 text-[15px]" role="alert">We couldn't load your cycle just now. Check your connection and open Home again.</p>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="min-h-screen bg-background px-4 py-6 space-y-4" aria-busy="true">
      <p className="sr-only" role="status">Loading…</p>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-64 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

// Home: the same short template for every life stage —
//   1. greeting, with the stage as a quiet "· change" link (to Me)
//   2. one hero: one fact, one sentence, one "Details" link
//   3. Today: ranked one-line rows, urgent first (lib/todayItems.ts); the
//      first 3 show, the rest behind "N more"; under it,
//      only when the period is 5+ days late, the "period late?" note
//   4. one filled button (opens the Log sheet or the stage's main tool;
//      in the latter case a quiet "Log today" link sits under it, so every
//      stage keeps one tap into today's mood/symptom log)
//   5. "More for <stage>": at most 4 links to detail pages
// Everything else lives one tap away: the stage's trackers and guides on
// /dashboard/stage, results and charts on Records, visits on Visits,
// settings and medicines on Me.

// Contraception: a daily-pill method gets "Log today's pill"; other
// methods (patch, ring, IUD …) get "Log today". Same per-device setting the
// contraception card stores. No method chosen yet: "Log today" too, so the
// button doesn't talk about a pill while the hero asks her to choose a method.
function hasDailyPill(userId: string): boolean {
  try {
    const raw = localStorage.getItem(`contraception:${userId}:method`);
    return !!raw && JSON.parse(raw) === 'pill';
  } catch {
    return false;
  }
}

const PatientDashboard = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  usePageTitle('Home');
  const p = useStageProfile();
  const { selectedMode: mode, profile, periodData, pregnancyDueDate, ivfStartDate, ivfPhase, weeksPregnant } = p;
  const rawSignals = useTodaySignals(periodData, profile?.full_name, { mode, pregnancyDueDate, ivfPhase });
  // The full cycle prediction, loaded once here for the dial and for the
  // Today row / late card: a period moved later by an ovulation found this
  // cycle is not "late" anywhere on Home (QA 2026-12-21).
  const cycleStage = mode === 'menstrual-cycle' || mode === 'conception';
  const cycleModel = useCycleModel(cycleStage);
  // Until it has loaded, no "late" row or card (it could vanish a moment later).
  const rawPd = rawSignals.periodDaysUntil;
  const signals = !cycleStage
    ? rawSignals
    : cycleModel.loaded
      ? { ...rawSignals, periodDaysUntil: periodDaysUntilWithOvulation(rawPd, cycleModel.prediction) }
      : { ...rawSignals, periodDaysUntil: rawPd != null && rawPd < 0 ? null : rawPd };
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const go = useGo(setSheet);
  const logSheetMounted = useOnceTrue(sheet !== null);
  useEffect(() => {
    const t = window.setTimeout(() => { void loadLogSheet().catch(() => { /* retried on first open */ }); }, 1500);
    return () => window.clearTimeout(t);
  }, []);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!loading && !user) navigate('/auth/login');
  }, [user, loading, navigate]);

  if (!loading && user && !mode && p.profileFailed) {
    return (
      <main className="min-h-screen bg-background px-4 py-6">
        <LoadFailed message="We couldn't load your Home just now. Check your connection and try again." onRetry={p.retry} />
      </main>
    );
  }
  if (loading || !mode) return <HomeSkeleton />;
  if (!user) return null;

  // Until her profile arrives (or when it cannot be loaded), greet her by
  // the name on her account rather than "there".
  const name = profile?.full_name || user.name || user.user_metadata?.full_name;
  const firstName = name ? name.split(' ')[0] : 'there';
  const primaryOpts = { weeksPregnant, dailyPill: hasDailyPill(user.id) };

  const hero =
    mode === 'pregnancy' && pregnancyDueDate ? <PregnancyBodyMap dueDate={pregnancyDueDate} name={name} />
    : mode === 'postpartum' ? <BabyBodyMap />
    : (mode === 'menstrual-cycle' || mode === 'conception') && !periodData && p.periodFailed
      ? <CycleLoadFailedHero />
    : (mode === 'menstrual-cycle' || mode === 'conception') && periodData
      ? <CycleDialHero lastPeriodStart={periodData.lastPeriodStart} cycleLength={periodData.cycleLength} name={name} mode={mode} model={cycleModel} />
    : mode === 'contraception' ? <PillRingHero name={name} />
    : mode === 'menopause' || mode === 'post-menopause' ? <MenopauseBodyMap name={name} mode={mode} />
    : mode === 'ivf' ? <IVFTimelineHero startDate={ivfStartDate} phase={ivfPhase} name={name} />
    : <ModeHeroStat selectedMode={mode} periodData={periodData} pregnancyDueDate={pregnancyDueDate} ivfStartDate={ivfStartDate} ivfPhase={ivfPhase} />;

  return (
    <Suspense fallback={<HomeSkeleton />}>
    <main className="min-h-screen bg-background">
      <div className="w-full max-w-2xl mx-auto px-4 pt-6 pb-8">
        <header className="mb-5">
          <DashboardHeader userName={firstName} selectedMode={mode} />
        </header>

        {hero}

        <TodayList items={rankedTodayItems(mode, signals)} go={go} loadState={signals.loadState} />

        <PeriodLateCard
          userId={user.id}
          mode={mode}
          periodDaysUntil={signals.periodReminders === false ? null : signals.periodDaysUntil}
          lastPeriodStart={periodData?.lastPeriodStart}
          onLog={() => setSheet('log')}
        />

        <PrimaryButton
          action={primaryActionFor(mode, primaryOpts)}
          secondary={secondaryActionFor(mode, primaryOpts)}
          go={go}
        />

        <MoreForStage stage={stageLabel(mode)} rows={moreFor(mode, { weeksPregnant })} go={go} />
      </div>

      {logSheetMounted && (
        <Suspense fallback={null}>
          <LogSheet open={sheet} onOpenChange={(o) => { if (!o) setSheet(null); }} mode={mode} weeksPregnant={weeksPregnant} />
        </Suspense>
      )}
    </main>
    </Suspense>
  );
};

export default PatientDashboard;
