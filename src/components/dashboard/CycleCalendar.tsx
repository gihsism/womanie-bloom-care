import { cn } from '@/lib/utils';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db } from '@/integrations/db/client';
import { saveDayLog } from '@/lib/dayLog';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { emitHealthDataChange, onHealthDataChange } from '@/lib/data-events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Settings2, Sparkles } from 'lucide-react';
import { formatDayMonth } from '@/lib/dateFormat';
import { format, addMonths, subMonths, addDays, differenceInDays, startOfDay, parseISO } from 'date-fns';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import TodayStatusCard from './calendar/TodayStatusCard';
import { saveCycleLength, cycleSettingsSaveOutcome, type CycleLengthDb } from '@/lib/cycleSettings';
import CalendarGrid from './calendar/CalendarGrid';
import CalendarLegend from './calendar/CalendarLegend';
import DailyLogSheet from './calendar/DailyLogSheet';
import DayActionSheet from './calendar/DayActionSheet';
import PeriodEndBanner from './calendar/PeriodEndBanner';
import OvulationHistoryCard from './calendar/OvulationHistoryCard';

import { useCyclePrediction, useSymptomPatterns, getCurrentCycleDay, isActivePeriod, type PeriodRecord, type DaySignal } from '@/hooks/useCyclePrediction';
import { useUserHealthContext } from '@/hooks/useUserHealthContext';
import { pregnancyBreaksFromBirths } from '@/lib/cycleInsights';
import { planPeriodStart } from '@/lib/periodStartPlan';
import { LoadFailed } from '@/components/LoadFailed';

interface CycleCalendarProps {
  lastPeriodStart?: Date;
  cycleLength?: number;
  periodLength?: number;
  selectedMode?: string;
  pregnancyDueDate?: Date | null;
  /** Home shows the cycle dial above, so the calendar skips its own
   *  day / next-period / fertile cards. */
  withHero?: boolean;
}

const CycleCalendar = ({ 
  lastPeriodStart: initialPeriodStart,
  cycleLength: initialCycleLength = 28,
  periodLength: initialPeriodLength = 5,
  selectedMode = 'menstrual-cycle',
  pregnancyDueDate,
  withHero = false,
}: CycleCalendarProps) => {
  const { toast } = useToast();
  
  const { user } = useAuth();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [periodRecords, setPeriodRecords] = useState<PeriodRecord[]>([]);
  const [manualCycleLength, setManualCycleLength] = useState<number | null>(null);
  const [manualPeriodLength, setManualPeriodLength] = useState<number | null>(null);
  const [markedOvulationDays, setMarkedOvulationDays] = useState<Set<string>>(new Set());
  const [daySignals, setDaySignals] = useState<Record<string, DaySignal>>({});
  const [births, setBirths] = useState<string[]>([]);
  
  const [isDailyLogSheetOpen, setIsDailyLogSheetOpen] = useState(false);
  const [dailyLogTab, setDailyLogTab] = useState<'symptoms' | 'mood' | 'intimacy' | 'discharge'>('symptoms');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tempCycleLength, setTempCycleLength] = useState(initialCycleLength);
  const [tempPeriodLength, setTempPeriodLength] = useState(initialPeriodLength);
  const [isDayActionOpen, setIsDayActionOpen] = useState(false);

  const onboardingEstimates = useMemo(() => ({
    cycleLength: manualCycleLength || initialCycleLength,
    periodLength: manualPeriodLength || initialPeriodLength,
    lastPeriodStart: initialPeriodStart ? format(initialPeriodStart, 'yyyy-MM-dd') : undefined,
  }), [manualCycleLength, manualPeriodLength, initialCycleLength, initialPeriodLength, initialPeriodStart]);

  const manualOverrides = useMemo(() => ({
    cycleLength: manualCycleLength || undefined,
    periodLength: manualPeriodLength || undefined,
  }), [manualCycleLength, manualPeriodLength]);

  const healthContext = useUserHealthContext();
  // A gap with a pregnancy in it is not a cycle (same rule as "Your cycle, explained").
  const breaks = useMemo(() => pregnancyBreaksFromBirths(births), [births]);
  const prediction = useCyclePrediction({
    periodRecords,
    daySignals,
    onboardingEstimates,
    manualOverrides,
    healthContext,
    breaks,
  });
  
  const symptomPatterns = useSymptomPatterns(
    periodRecords,
    daySignals,
    prediction.averageCycleLength
  );

  const periodStarts = useMemo(() => periodRecords.map(r => String(r.period_start_date).slice(0, 10)), [periodRecords]);
  const lutealModel = useMemo(() => ({
    lutealLength: prediction.lutealLength,
    source: prediction.lutealSource,
    cycles: prediction.learnedCycles,
  }), [prediction.lutealLength, prediction.lutealSource, prediction.learnedCycles]);

  const cycleLength = prediction.averageCycleLength;
  const periodLength = prediction.averagePeriodLength;

  const loadCalendarData = useCallback(async () => {
    try {
      if (!user) return;

      const { data: periodData, error: periodError } = await db
        .from('period_tracking')
        .select('*')
        .eq('user_id', user.id)
        .order('period_start_date', { ascending: false });

      // An empty list is a real answer: after she removes her only period
      // the calendar must stop showing it (it kept the old rows before).
      // A failed read is not: offline it said "Start tracking your cycle"
      // to someone with periods logged (QA 2026-12-10).
      setLoadFailed(!!periodError);
      if (!periodError) {
        // Calendar days only ('YYYY-MM-DD'), as useCycleModel reads them: a
        // timestamp at UTC midnight is the day before west of UTC.
        const rows = ((periodData as PeriodRecord[] | null) ?? []).map(p => ({
          ...p,
          period_start_date: String(p.period_start_date).slice(0, 10),
          period_end_date: p.period_end_date ? String(p.period_end_date).slice(0, 10) : null,
        }));
        setPeriodRecords(rows);
        if (rows.length > 0) setTempCycleLength(rows[0]?.cycle_length || initialCycleLength);
      }

      const { data: signalsData } = await db
        .from('daily_health_signals')
        .select('*')
        .eq('user_id', user.id);

      if (signalsData) {
        const signalsMap: Record<string, DaySignal> = {};
        signalsData.forEach((signal: { signal_date: string; symptoms: string[] | null; intercourse: unknown; mood: string[] | null; discharge: string | null; notes: string | null }) => {
          signalsMap[signal.signal_date] = {
            date: signal.signal_date,
            symptoms: signal.symptoms || [],
            // Older saves can hold `{}` (not a list): no entries.
            intercourse: Array.isArray(signal.intercourse) ? (signal.intercourse as DaySignal['intercourse']) : [],
            mood: signal.mood || [],
            discharge: signal.discharge || 'none',
            notes: signal.notes || '',
          };
        });
        setDaySignals(signalsMap);
      }

      const [b, r] = await Promise.all([
        db.from('babies').select('birth_date').eq('user_id', user.id),
        db.from('birth_records').select('birth_at').eq('user_id', user.id),
      ]);
      const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
      setBirths([
        ...((b.data as { birth_date: string | null }[] | null) ?? []).map(x => day(x.birth_date)),
        ...((r.data as { birth_at: string | null }[] | null) ?? []).map(x => day(x.birth_at)),
      ].filter((x): x is string => !!x));
    } catch (error) {
      console.error('Error loading calendar data:', error);
      setLoadFailed(true);
      toast({ title: 'Error', description: 'Failed to load calendar data', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Load on mount and again when auth resolves (user can arrive after
  // first render); also refresh when other surfaces emit a health-data
  // change — e.g. the patient logs a period from DailyLogging in
  // another tab/page and the calendar should reflect it without a
  // manual reload.
  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);
  useEffect(() => onHealthDataChange(loadCalendarData), [loadCalendarData]);

  // Determine which record is the "active" (ongoing) period:
  // - end_date is null, OR
  // - end_date === start_date AND start is within avgPeriodLength+2 days of today (legacy single-day record)
  const getEffectiveEnd = useCallback((record: PeriodRecord): string | null => {
    if (record.period_end_date === null) return null;
    // Legacy: if end === start and it's recent, treat as active
    if (
      record.period_end_date === record.period_start_date &&
      differenceInDays(new Date(), parseISO(record.period_start_date)) <= periodLength + 2
    ) {
      return null; // treat as active/unconfirmed
    }
    return record.period_end_date;
  }, [periodLength]);

  // Confirmed period days: from start to confirmed end_date (solid)
  const confirmedPeriodDays = useMemo(() => {
    const days = new Set<string>();
    periodRecords.forEach(record => {
      const effectiveEnd = getEffectiveEnd(record);
      if (effectiveEnd === null) return; // skip active periods
      const start = parseISO(record.period_start_date);
      const end = parseISO(effectiveEnd);
      let current = start;
      while (current <= end) {
        days.add(format(current, 'yyyy-MM-dd'));
        current = addDays(current, 1);
      }
    });
    return days;
  }, [periodRecords, getEffectiveEnd]);

  // Active (unconfirmed) period days: start is confirmed, end is predicted.
  //
  // Cap how far we visually extend bleeding past the predicted end —
  // otherwise a period the user forgot to end balloons through every
  // day since (so a forgotten log from January reads as "still
  // bleeding" in March). Two extra days past predicted end is enough
  // grace for someone who's "running long" without making the
  // calendar look like a medical mystery.
  const ACTIVE_PERIOD_GRACE_DAYS = 2;
  const { activePeriodConfirmedDays, activePeriodPredictedDays } = useMemo(() => {
    const confirmed = new Set<string>();
    const predicted = new Set<string>();

    const activeRecord = periodRecords.find(r => getEffectiveEnd(r) === null);
    if (!activeRecord) return { activePeriodConfirmedDays: confirmed, activePeriodPredictedDays: predicted };

    const start = parseISO(activeRecord.period_start_date);
    const today = startOfDay(new Date());
    const predictedEnd = addDays(start, periodLength - 1);
    const renderEnd = addDays(predictedEnd, ACTIVE_PERIOD_GRACE_DAYS);
    const effectiveEnd = today < renderEnd ? today : renderEnd;

    // Solid days from start through min(today, predictedEnd, renderEnd).
    let d = start;
    while (d <= effectiveEnd && d <= predictedEnd) {
      confirmed.add(format(d, 'yyyy-MM-dd'));
      d = addDays(d, 1);
    }
    // If today is before predicted end, remaining days up to predicted end → dashed.
    if (today < predictedEnd) {
      d = addDays(today, 1);
      while (d <= predictedEnd) {
        predicted.add(format(d, 'yyyy-MM-dd'));
        d = addDays(d, 1);
      }
    }
    // If today is past predicted end but within the grace window,
    // mark grace days as solid so a slightly-long period reads
    // accurately. Anything beyond the grace window stops marking
    // days entirely — the period is treated as visually ended even
    // though the DB row is still active. The user can confirm or
    // adjust from the period-end banner / log sheet.
    if (today > predictedEnd && today <= renderEnd) {
      d = addDays(predictedEnd, 1);
      while (d <= today) {
        confirmed.add(format(d, 'yyyy-MM-dd'));
        d = addDays(d, 1);
      }
    }

    return { activePeriodConfirmedDays: confirmed, activePeriodPredictedDays: predicted };
  }, [periodRecords, periodLength, getEffectiveEnd]);

  // Merge all confirmed period days
  const allConfirmedPeriodDays = useMemo(() => {
    const merged = new Set(confirmedPeriodDays);
    activePeriodConfirmedDays.forEach(d => merged.add(d));
    return merged;
  }, [confirmedPeriodDays, activePeriodConfirmedDays]);

  const activePeriodRecord = periodRecords.find(r => getEffectiveEnd(r) === null) ?? null;
  const hasActivePeriod = activePeriodRecord !== null;
  
  const isPeriodDay = (date: Date): boolean => {
    return allConfirmedPeriodDays.has(format(date, 'yyyy-MM-dd'));
  };
  
  const isOvulationMarked = (date: Date): boolean => {
    return markedOvulationDays.has(format(date, 'yyyy-MM-dd'));
  };

  // ─── Period Start (new flow) ───
  const handleStartPeriod = async (date: Date) => {
    try {
      if (!user) return;

      const dateKey = format(date, 'yyyy-MM-dd');

      // Her latest period is saved open (no end) until she confirms the
      // end; one added before a later period gets her usual length, and a
      // period she never ended is closed (lib/periodStartPlan).
      const plan = planPeriodStart({ date: dateKey, records: periodRecords, periodLength });
      const { error } = await db.from('period_tracking').insert({
        user_id: user.id,
        period_start_date: dateKey,
        period_end_date: plan.end,
        cycle_length: cycleLength,
      });
      if (error) throw error;
      for (const c of plan.close) {
        await db
          .from('period_tracking')
          .update({ period_end_date: c.end })
          .eq('user_id', user.id)
          .eq('period_start_date', c.start);
      }

      toast(plan.end
        ? { title: 'Period added', description: `Saved as ${periodLength} days. Tap a day of it to remove it.` }
        : { title: 'Period started', description: `Predicted to last ~${periodLength} days. We'll check in with you.` });

      emitHealthDataChange();
      loadCalendarData();
    } catch (error) {
      console.error('Error starting period:', error);
      toast({ title: 'Error', description: 'Failed to log period start', variant: 'destructive' });
    }
  };

  // ─── Period End Confirmation ───
  const handleEndPeriod = async (endDate: string) => {
    try {
      if (!user) return;

      const activeRecord = periodRecords.find(isActivePeriod);
      if (!activeRecord) return;

      const { error } = await db
        .from('period_tracking')
        .update({ period_end_date: endDate })
        .eq('user_id', user.id)
        .eq('period_start_date', activeRecord.period_start_date);
      if (error) throw error;

      const duration = differenceInDays(parseISO(endDate), parseISO(activeRecord.period_start_date)) + 1;
      toast({
        title: 'Period ended',
        description: `Logged ${duration} day period. Predictions updated.`,
      });

      emitHealthDataChange();
      loadCalendarData();
    } catch (error) {
      console.error('Error ending period:', error);
      toast({ title: 'Error', description: 'Failed to update period end', variant: 'destructive' });
    }
  };

  const handleStillGoing = () => {
    toast({ title: 'Got it', description: "We'll check again tomorrow." });
  };

  // ─── Remove a period record ───
  const handleRemovePeriod = async (date: Date) => {
    try {
      if (!user) return;

      const record = periodRecords.find(r => {
        const start = parseISO(r.period_start_date);
        const end = r.period_end_date ? parseISO(r.period_end_date) : addDays(start, periodLength);
        return date >= start && date <= end;
      });

      if (record) {
        const { error } = await db
          .from('period_tracking')
          .delete()
          .eq('user_id', user.id)
          .eq('period_start_date', record.period_start_date);
        if (error) throw error;

        toast({ title: 'Period removed' });
        emitHealthDataChange();
        loadCalendarData();
      }
    } catch (error) {
      console.error('Error removing period:', error);
      toast({ title: 'Error', description: 'Failed to remove period', variant: 'destructive' });
    }
  };
  
  const handleToggleOvulationDay = (date: Date) => {
    const dateKey = format(date, 'yyyy-MM-dd');
    setMarkedOvulationDays(prev => {
      const next = new Set(prev);
      if (next.has(dateKey)) {
        next.delete(dateKey);
        toast({ title: 'Ovulation marker removed' });
      } else {
        next.clear();
        next.add(dateKey);
        toast({ title: 'Ovulation marked', description: formatDayMonth(date) });
      }
      return next;
    });
  };
  
  // Each tap is saved as a merge against the day as it was before the tap
  // (lib/dayLog.ts): two quick taps landing out of order, or a log saved
  // from the daily log form or another device meanwhile, are all kept.
  const saveSeq = useRef(new Map<string, number>());
  const saveHealthSignal = async (date: Date, before: DaySignal, signal: DaySignal) => {
    try {
      if (!user) return;
      const dateKey = format(date, 'yyyy-MM-dd');
      const seq = (saveSeq.current.get(dateKey) ?? 0) + 1;
      saveSeq.current.set(dateKey, seq);
      const fields = (sig: DaySignal) => ({
        symptoms: sig.symptoms,
        intercourse: sig.intercourse,
        mood: sig.mood,
        discharge: sig.discharge,
        notes: sig.notes,
      });
      const r = await saveDayLog(dateKey, fields(before), fields(signal));
      if (!r.ok) throw new Error('Failed to save');
      // Show the day as stored (with anything merged in), unless a later
      // tap on the same day is already on its way.
      if (saveSeq.current.get(dateKey) === seq) {
        setDaySignals(prev => ({
          ...prev,
          [dateKey]: {
            ...signal,
            symptoms: r.row.symptoms ?? [],
            mood: r.row.mood ?? [],
            intercourse: Array.isArray(r.row.intercourse) ? (r.row.intercourse as DaySignal['intercourse']) : signal.intercourse,
            discharge: (r.row.discharge as DaySignal['discharge'] | null | undefined) ?? signal.discharge,
            notes: r.row.notes ?? '',
          },
        }));
      }
      emitHealthDataChange();
    } catch (error) {
      console.error('Error saving health signal:', error);
      toast({ title: 'Error', description: 'Failed to save health signal', variant: 'destructive' });
    }
  };

  const getSignalForDate = (date: Date): DaySignal => {
    const dateKey = format(date, 'yyyy-MM-dd');
    return daySignals[dateKey] || { date: dateKey, symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: '' };
  };
  
  const updateSignalForDate = (date: Date, updates: Partial<DaySignal>) => {
    const dateKey = format(date, 'yyyy-MM-dd');
    const before = getSignalForDate(date);
    const updatedSignal = { ...before, ...updates };
    setDaySignals(prev => ({ ...prev, [dateKey]: updatedSignal }));
    saveHealthSignal(date, before, updatedSignal);
  };

  const hasAnyData = periodRecords.length > 0 || !!initialPeriodStart;

  const lastPeriodStart = periodRecords.length > 0 
    ? parseISO(periodRecords[0].period_start_date)
    : initialPeriodStart || new Date(2025, 9, 1);

  const currentCycleDay = hasAnyData ? getCurrentCycleDay(lastPeriodStart) : 0;

  const handleDateSelect = (date: Date) => {
    setSelectedDate(date);
    setIsDayActionOpen(true);
  };

  const handleSaveCycleSettings = async () => {
    // A failed write keeps the dialog open and says so (lib/cycleSettings.ts).
    const saved = periodRecords.length > 0 && user
      ? await saveCycleLength(db as unknown as CycleLengthDb, user.id, periodRecords[0].period_start_date, tempCycleLength)
      : true;
    const outcome = cycleSettingsSaveOutcome(saved, tempCycleLength, tempPeriodLength);
    toast(outcome.toast);
    if (!outcome.apply) return;
    setManualCycleLength(tempCycleLength);
    setManualPeriodLength(tempPeriodLength);
    setIsSettingsOpen(false);
  };

  const showCycleInfo = !['pregnancy', 'menopause', 'post-menopause'].includes(selectedMode);

  if (isLoading) {
    // In the cycle stages the loaded calendar (summary, legend, month, notes)
    // is ~1400px on a 390px phone; this placeholder was ~400px, so the cards
    // below it showed first and were then pushed off the screen (Stage page
    // layout shift 0.50 measured on womanie.info, QA 2026-12-24). Reserving
    // the visible screen keeps them below the fold until the calendar is in.
    return (
      <Card className={cn('p-4', showCycleInfo && 'min-h-[calc(100svh-6rem)]')} data-testid="cycle-calendar-loading">
        <div className="animate-pulse space-y-4">
          <div className="h-20 bg-muted rounded-xl" />
          <div className="h-8 bg-muted rounded-full w-2/3" />
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="aspect-square bg-muted rounded-full" />
            ))}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Period End Confirmation Banner */}
      {showCycleInfo && hasAnyData && (
        <PeriodEndBanner
          periodRecords={periodRecords}
          avgPeriodLength={periodLength}
          onEndPeriod={handleEndPeriod}
          onStillGoing={handleStillGoing}
        />
      )}

      {showCycleInfo && !hasAnyData && loadFailed && (
        <LoadFailed message="We couldn't load your periods just now. Check your connection and try again." onRetry={() => { void loadCalendarData(); }} className="p-6" />
      )}

      {/* Empty state when no period data */}
      {showCycleInfo && !hasAnyData && !loadFailed && (
        <Card className="p-6 text-center space-y-3 border-dashed border-2 border-primary/30 bg-primary/5">
          <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <Sparkles aria-hidden="true" className="h-6 w-6 text-primary" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">Start tracking your cycle</h3>
          <p className="text-sm text-muted-foreground max-w-xs mx-auto">
            Tap any day on the calendar below to mark the first day of your period. We'll use that to build personalised predictions.
          </p>
        </Card>
      )}

      {/* Today's Status Card — only when we have data */}
      {showCycleInfo && hasAnyData && (
        <TodayStatusCard
          cycleDay={currentCycleDay}
          periodLength={periodLength}
          selectedMode={selectedMode}
          prediction={prediction}
          symptomPatterns={symptomPatterns}
          periodRecords={periodRecords}
          withHero={withHero}
        />
      )}

      {/* Calendar Card */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-1 mb-4">
          <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="tap-target h-8 w-8 shrink-0" aria-label="Previous month">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          
          {/* Polite: the new month is read out after Previous / Next month. */}
          <h4 aria-level={2} aria-live="polite" className="font-display text-base sm:text-lg whitespace-nowrap min-w-0 truncate" style={{ fontWeight: 500 }}>
            {format(currentMonth, 'MMMM yyyy')}
          </h4>
          
          {/* gap-3: the 44 px touch areas of Next month and Cycle Settings do not overlap */}
          <div className="flex items-center gap-3 shrink-0">
            <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="tap-target h-8 w-8" aria-label="Next month">
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            
            {showCycleInfo && (
              <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm" className="tap-target h-8 w-8 p-0 sm:w-auto sm:px-3 gap-1.5 text-xs font-medium" aria-label="Cycle Settings">
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Cycle Settings</span>
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-sm">
                  <DialogHeader>
                    <DialogTitle>Cycle Settings</DialogTitle>
                    <DialogDescription>
                      {/* Regular / irregular only from 3+ counted cycles, as the Today card:
                          with 0-1 cycles the spread is 0 and it said "regular" (QA 2026-12-21). */}
                      {`Predicted cycle length: ${prediction.averageCycleLength} days (${prediction.cyclesCounted >= 3 ? (prediction.isRegular ? 'regular' : 'irregular') : 'too few cycles logged to say if regular'})`}
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <label htmlFor="cc-cycle-length" className="text-sm font-medium">Average Cycle Length</label>
                      <Select value={tempCycleLength.toString()} onValueChange={(v) => setTempCycleLength(parseInt(v))}>
                        <SelectTrigger id="cc-cycle-length"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: 24 }, (_, i) => i + 21).map((days) => (
                            <SelectItem key={days} value={days.toString()}>
                              {days} days {days === prediction.averageCycleLength && '(predicted)'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {`${prediction.dataQualityMessage}. Confidence: ${prediction.confidenceLevel}`}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="cc-period-length" className="text-sm font-medium">Average Period Length</label>
                      <Select value={tempPeriodLength.toString()} onValueChange={(v) => setTempPeriodLength(parseInt(v))}>
                        <SelectTrigger id="cc-period-length"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: 10 }, (_, i) => i + 2).map((days) => (
                            <SelectItem key={days} value={days.toString()}>
                              {days} days {days === prediction.averagePeriodLength && '(predicted)'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        How many days your period typically lasts
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p>• Standard deviation: ±{prediction.standardDeviation.toFixed(1)} days</p>
                      <p>• Cycle trend: {prediction.cycleTrend}</p>
                      <p>• Prediction window: ±{prediction.confidenceWindow} days</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => { setTempCycleLength(prediction.averageCycleLength); setTempPeriodLength(prediction.averagePeriodLength); setIsSettingsOpen(false); }} className="flex-1">Cancel</Button>
                      <Button onClick={handleSaveCycleSettings} className="flex-1">Save</Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </div>

        <CalendarGrid
          currentMonth={currentMonth}
          selectedDate={selectedDate}
          onSelectDate={handleDateSelect}
          onShiftMonth={(d) => setCurrentMonth(m => addMonths(m, d))}
          lastPeriodStart={lastPeriodStart}
          cycleLength={cycleLength}
          periodLength={periodLength}
          selectedMode={selectedMode}
          daySignals={daySignals}
          periodDays={allConfirmedPeriodDays}
          predictedPeriodDays={activePeriodPredictedDays}
          markedOvulationDays={markedOvulationDays}
          prediction={prediction}
          periodRecords={periodRecords}
          pregnancyDueDate={pregnancyDueDate}
        />

        <CalendarLegend selectedMode={selectedMode} />
      </Card>

      {/* Last 6 cycles: when ovulation happened and the luteal phase */}
      {(selectedMode === 'menstrual-cycle' || selectedMode === 'conception') && (
        <OvulationHistoryCard
          periodStarts={periodStarts}
          signals={daySignals}
          progesterone={healthContext.labs.progesterone ?? null}
          model={lutealModel}
        />
      )}

      {/* Day Action Sheet */}
      <DayActionSheet
        open={isDayActionOpen}
        onOpenChange={setIsDayActionOpen}
        date={selectedDate}
        isPeriodDay={selectedDate ? isPeriodDay(selectedDate) : false}
        isOvulationDay={selectedDate ? isOvulationMarked(selectedDate) : false}
        hasActivePeriod={hasActivePeriod}
        activePeriodStartDate={activePeriodRecord?.period_start_date ?? null}
        onStartPeriod={() => selectedDate && handleStartPeriod(selectedDate)}
        onRemovePeriodDay={() => selectedDate && handleRemovePeriod(selectedDate)}
        onMarkOvulation={() => selectedDate && handleToggleOvulationDay(selectedDate)}
        onEndPeriod={handleEndPeriod}
        onLogSymptoms={() => { setIsDayActionOpen(false); setDailyLogTab('symptoms'); setIsDailyLogSheetOpen(true); }}
        onLogMood={() => { setIsDayActionOpen(false); setDailyLogTab('mood'); setIsDailyLogSheetOpen(true); }}
        onLogIntimacy={() => { setIsDayActionOpen(false); setDailyLogTab('intimacy'); setIsDailyLogSheetOpen(true); }}
        onLogDischarge={() => { setIsDayActionOpen(false); setDailyLogTab('discharge'); setIsDailyLogSheetOpen(true); }}
      />

      {/* Daily Log Sheet */}
      <DailyLogSheet
        open={isDailyLogSheetOpen}
        onOpenChange={setIsDailyLogSheetOpen}
        date={selectedDate}
        signal={selectedDate ? getSignalForDate(selectedDate) : { date: '', symptoms: [], intercourse: [], mood: [], discharge: 'none', notes: '' }}
        onUpdateSignal={(updates) => { if (selectedDate) updateSignalForDate(selectedDate, updates); }}
        activeTab={dailyLogTab}
      />
    </div>
  );
};

export default CycleCalendar;
