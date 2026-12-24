import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { calendarDayLabel } from '@/lib/calendarDayLabel';
import { predictionsPaused } from '@/lib/periodLate';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, startOfWeek, endOfWeek, addDays, addMonths, parseISO, differenceInDays } from 'date-fns';
import { Droplet, Sparkles, Heart, CloudRain } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CyclePrediction, PeriodRecord } from '@/hooks/useCyclePrediction';

interface DaySignal {
  symptoms: string[];
  intercourse: { protected: boolean }[];
  mood: string[];
  discharge: string;
}

interface CalendarGridProps {
  currentMonth: Date;
  selectedDate: Date | null;
  onSelectDate: (date: Date) => void;
  /** PageUp / PageDown on a day: show the previous / next month. */
  onShiftMonth?: (delta: -1 | 1) => void;
  lastPeriodStart: Date;
  cycleLength: number;
  periodLength: number;
  selectedMode: string;
  daySignals: Record<string, DaySignal>;
  periodDays?: Set<string>;
  predictedPeriodDays?: Set<string>;
  markedOvulationDays?: Set<string>;
  prediction: CyclePrediction;
  periodRecords?: PeriodRecord[];
  pregnancyDueDate?: Date | null;
}

const CalendarGrid = ({
  currentMonth,
  selectedDate,
  onSelectDate,
  onShiftMonth,
  selectedMode,
  daySignals,
  periodDays = new Set(),
  predictedPeriodDays = new Set(),
  markedOvulationDays = new Set(),
  prediction,
  periodRecords = [],
  pregnancyDueDate
}: CalendarGridProps) => {
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    return eachDayOfInterval({ start: calendarStart, end: calendarEnd });
  }, [currentMonth]);

  // Build prediction sets for multi-cycle display
  const { futurePeriodSet, predictedOvulationSet, fertileSet, pmsSet, lowConfidencePeriodSet } = useMemo(() => {
    const fPeriod = new Set<string>();
    const pOvulation = new Set<string>();
    const pFertile = new Set<string>();
    const pPms = new Set<string>();
    // "Low-confidence" pre/post pad around the predicted period start
    // — visible as a lighter shade so the user can see the
    // confidenceWindow visually instead of only as a "±N days" text.
    const lcPeriod = new Set<string>();

    // Don't generate any predictions if there are no period records
    if (periodRecords.length === 0) {
      return { futurePeriodSet: fPeriod, predictedOvulationSet: pOvulation, fertileSet: pFertile, pmsSet: pPms, lowConfidencePeriodSet: lcPeriod };
    }

    const avgCycle = prediction.averageCycleLength;
    const avgPeriod = prediction.averagePeriodLength;
    // Her own luteal length (learned from LH/temperature cycles) so the
    // calendar marks the same ovulation day as the Home dial and cards.
    const lutealPhase = prediction.lutealLength ?? 14;
    const window = prediction.confidenceWindow;
    const key = (d: Date) => format(d, 'yyyy-MM-dd');
    // Past cycles where an ovulation day was actually found in her logs.
    const detectedByStart = new Map<string, Date>();
    for (const c of prediction.learnedCycles ?? []) detectedByStart.set(key(c.start), c.ovulation.date);

    const sorted = [...periodRecords].sort(
      (a, b) => new Date(a.period_start_date).getTime() - new Date(b.period_start_date).getTime()
    );
    // More than 14 days late: Home says "No period logged for N days" and
    // predicts nothing. The prediction has rolled on by whole cycles, so
    // the running cycle's ovulation / PMS days and the future periods
    // painted here would be guesses with no basis (QA 2026-12-24). Past,
    // completed cycles keep their marks.
    const paused = predictionsPaused(periodRecords, prediction.ovulationBasedStart ?? null);

    // Past cycles: calculate ovulation/fertile for each
    for (let i = 0; i < sorted.length; i++) {
      const currentStart = parseISO(sorted[i].period_start_date);
      const isRunning = i === sorted.length - 1;
      if (isRunning && paused) continue;
      const nextStart = !isRunning
        ? parseISO(sorted[i + 1].period_start_date)
        : prediction.predictedPeriodStart;

      const ovDate = isRunning
        ? prediction.predictedOvulationDate
        : detectedByStart.get(key(currentStart)) ?? addDays(nextStart, -lutealPhase);
      pOvulation.add(format(ovDate, 'yyyy-MM-dd'));

      let d = addDays(ovDate, -5);
      const fEnd = addDays(ovDate, 1);
      while (d <= fEnd) { pFertile.add(format(d, 'yyyy-MM-dd')); d = addDays(d, 1); }

      d = addDays(nextStart, -5);
      while (d < nextStart) { pPms.add(format(d, 'yyyy-MM-dd')); d = addDays(d, 1); }
    }

    // Future predictions: 3 cycles
    // Anchored on the personal next-period prediction, then whole
    // average cycles after it.
    const firstFuture = prediction.predictedPeriodStart;

    for (let cycle = 1; cycle <= (paused ? 0 : 3); cycle++) {
      const futureStart = addDays(firstFuture, avgCycle * (cycle - 1));
      const futureEnd = addDays(futureStart, avgPeriod - 1);
      let d = futureStart;
      while (d <= futureEnd) { fPeriod.add(format(d, 'yyyy-MM-dd')); d = addDays(d, 1); }

      // Confidence band: window days before predicted start + window
      // days after predicted end. Only paint days *not* already in the
      // solid prediction set so the bullseye stays distinct.
      if (window > 0) {
        for (let off = 1; off <= window; off++) {
          const before = format(addDays(futureStart, -off), 'yyyy-MM-dd');
          const after = format(addDays(futureEnd, off), 'yyyy-MM-dd');
          if (!fPeriod.has(before)) lcPeriod.add(before);
          if (!fPeriod.has(after)) lcPeriod.add(after);
        }
      }

      const nextCycleStart = addDays(firstFuture, avgCycle * cycle);
      const ovDate = addDays(nextCycleStart, -lutealPhase);
      pOvulation.add(format(ovDate, 'yyyy-MM-dd'));

      d = addDays(ovDate, -5);
      const fEnd = addDays(ovDate, 1);
      while (d <= fEnd) { pFertile.add(format(d, 'yyyy-MM-dd')); d = addDays(d, 1); }

      d = addDays(nextCycleStart, -5);
      while (d < nextCycleStart) { pPms.add(format(d, 'yyyy-MM-dd')); d = addDays(d, 1); }
    }

    return { futurePeriodSet: fPeriod, predictedOvulationSet: pOvulation, fertileSet: pFertile, pmsSet: pPms, lowConfidencePeriodSet: lcPeriod };
  }, [prediction, periodRecords]);

  const isPregnancyMode = selectedMode === 'pregnancy' && pregnancyDueDate;
  const gestationStart = pregnancyDueDate ? addDays(pregnancyDueDate, -280) : null;

  const getPregnancyWeek = (date: Date): number | null => {
    if (!gestationStart) return null;
    const days = differenceInDays(date, gestationStart);
    if (days < 0) return null;
    return Math.floor(days / 7);
  };

  // Group calendar days into weeks (rows of 7)
  const calendarWeeks = useMemo(() => {
    const weeks: Date[][] = [];
    for (let i = 0; i < calendarDays.length; i += 7) {
      weeks.push(calendarDays.slice(i, i + 7));
    }
    return weeks;
  }, [calendarDays]);

  const today = new Date();

  const getDayType = (date: Date) => {
    if (['pregnancy', 'menopause', 'post-menopause'].includes(selectedMode)) {
      return { type: 'regular' as const, bgClass: 'bg-muted/30', textClass: 'text-foreground', dashed: false, active: false };
    }

    const dateKey = format(date, 'yyyy-MM-dd');
    const signal = daySignals[dateKey];
    const isConfirmedPeriod = periodDays.has(dateKey);
    const isPredictedActivePeriod = predictedPeriodDays.has(dateKey);
    const isToday = isSameDay(date, today);

    // 1) User-confirmed ovulation
    if (markedOvulationDays.has(dateKey)) {
      return { type: 'ovulation' as const, bgClass: 'bg-secondary', textClass: 'text-secondary-foreground', dashed: false, active: false };
    }

    // 2) EWCM discharge
    if (signal?.discharge === 'ewcm') {
      return { type: 'ovulation' as const, bgClass: 'bg-secondary', textClass: 'text-secondary-foreground', dashed: false, active: false };
    }

    // 3) Confirmed period days (solid)
    if (isConfirmedPeriod) {
      return { type: 'period' as const, bgClass: 'bg-primary', textClass: 'text-primary-foreground', dashed: false, active: isToday };
    }

    // 4) Predicted period for active (unconfirmed) period — dashed
    if (isPredictedActivePeriod) {
      return { type: 'predicted-active-period' as const, bgClass: 'bg-primary/20', textClass: 'text-foreground', dashed: true, active: isToday };
    }

    // 5) Predicted ovulation
    if (predictedOvulationSet.has(dateKey) && !isConfirmedPeriod) {
      return { type: 'predicted-ovulation' as const, bgClass: 'bg-secondary/50', textClass: 'text-foreground', dashed: true, active: false };
    }

    // 6) Future predicted period
    if (futurePeriodSet.has(dateKey)) {
      return { type: 'predicted-period' as const, bgClass: 'bg-primary/15', textClass: 'text-foreground', dashed: true, active: false };
    }

    // 6b) Confidence band around the predicted period — lighter shade
    // so the user sees the ±N day uncertainty as a tinted halo rather
    // than only a number.
    if (lowConfidencePeriodSet.has(dateKey)) {
      return { type: 'predicted-period-band' as const, bgClass: 'bg-primary/5', textClass: 'text-muted-foreground', dashed: true, active: false };
    }

    // 7) Fertile window
    if (fertileSet.has(dateKey) && !isConfirmedPeriod) {
      return { type: 'fertile' as const, bgClass: 'bg-accent/50', textClass: 'text-foreground', dashed: false, active: false };
    }

    // 8) PMS window
    if (pmsSet.has(dateKey) && !isConfirmedPeriod) {
      return { type: 'pms' as const, bgClass: 'bg-amber-100 dark:bg-amber-900/30', textClass: 'text-foreground', dashed: false, active: false };
    }

    return { type: 'regular' as const, bgClass: 'bg-transparent', textClass: 'text-foreground', dashed: false, active: false };
  };

  const weekDays: Array<[string, string]> = [['S', 'Sunday'], ['M', 'Monday'], ['T', 'Tuesday'], ['W', 'Wednesday'], ['T', 'Thursday'], ['F', 'Friday'], ['S', 'Saturday']];

  // Keyboard (A11Y 2026-12-22): the month is one grid with one Tab stop;
  // the arrow keys move a day / a week, Home / End go to the start / end of
  // the week. The stop sits on the selected day, else today, else the 1st.
  const dayKeys = calendarDays.map(d => format(d, 'yyyy-MM-dd'));
  const monthKeyPrefix = format(currentMonth, 'yyyy-MM');
  const pickDefault = () => {
    const sel = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
    if (sel && sel.startsWith(monthKeyPrefix)) return sel;
    const t = format(today, 'yyyy-MM-dd');
    if (t.startsWith(monthKeyPrefix)) return t;
    return `${monthKeyPrefix}-01`;
  };
  const [focusKey, setFocusKey] = useState<string>(pickDefault);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  // A new month (or a new selection) moves the Tab stop with it.
  const selectedKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
  useEffect(() => {
    if (!focusKey.startsWith(monthKeyPrefix)) setFocusKey(pickDefault());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKeyPrefix, selectedKey]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focusKey}"]`)?.focus();
  }, [focusKey]);

  const onDayKeyDown = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if ((e.key === 'PageUp' || e.key === 'PageDown') && onShiftMonth) {
      e.preventDefault();
      const delta = e.key === 'PageUp' ? -1 : 1;
      // Same day number in the new month (31 Jan -> 28 Feb).
      const target = addMonths(parseISO(key), delta);
      moveFocus.current = true;
      setFocusKey(format(target, 'yyyy-MM-dd'));
      onShiftMonth(delta);
      return;
    }
    const idx = dayKeys.indexOf(key);
    const col = idx % 7;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -col, End: 6 - col };
    if (!(e.key in step)) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(dayKeys.length - 1, idx + step[e.key]));
    moveFocus.current = true;
    setFocusKey(dayKeys[next]);
  };

  const cols = isPregnancyMode ? "grid-cols-[2rem_repeat(7,1fr)]" : "grid-cols-7";

  return (
    <div ref={gridRef} role="grid" aria-label={format(currentMonth, 'MMMM yyyy')} className="space-y-2">
      <div role="row" className={cn("grid gap-1", cols)}>
        {isPregnancyMode && (
          <div role="columnheader" className="text-center text-[0.625rem] font-medium text-muted-foreground py-2">
            <span aria-hidden="true">Wk</span><span className="sr-only">Pregnancy week</span>
          </div>
        )}
        {weekDays.map(([short, full], i) => (
          <div key={i} role="columnheader" className="text-center text-xs font-medium text-muted-foreground py-2">
            <span aria-hidden="true">{short}</span><span className="sr-only">{full}</span>
          </div>
        ))}
      </div>

      <div role="rowgroup" className="space-y-1">
        {calendarWeeks.map((week, weekIdx) => {
          // Get pregnancy week from the middle of the row (Wednesday)
          const midDay = week[3] || week[0];
          const pregWeek = isPregnancyMode ? getPregnancyWeek(midDay) : null;

          return (
            <div key={weekIdx} role="row" className={cn("grid gap-1", cols)}>
              {isPregnancyMode && (
                <div role="rowheader" className="flex items-center justify-center">
                  {pregWeek !== null && pregWeek >= 0 && pregWeek <= 42 ? (
                    <span className={cn(
                      "text-[0.625rem] font-bold rounded-md px-1 py-0.5",
                      pregWeek === getPregnancyWeek(today) ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    )}>
                      <span className="sr-only">Week </span>{pregWeek}
                    </span>
                  ) : (
                    <span className="text-[0.625rem] text-muted-foreground/30" aria-hidden="true">–</span>
                  )}
                </div>
              )}
              {week.map((date) => {
                const dayType = getDayType(date);
                const isToday = isSameDay(date, today);
                const inCurrentMonth = isSameMonth(date, currentMonth);
                // Days of the previous / next month: plain grey numbers, readable
                // (4.5:1), instead of a faded coloured cell (1.9:1, axe 2026-12-02).
                const dayInfo = inCurrentMonth
                  ? dayType
                  : { ...dayType, type: 'regular' as const, bgClass: 'bg-transparent', textClass: 'text-muted-foreground', dashed: false, active: false };
                const isSelected = selectedDate && isSameDay(date, selectedDate);
                const dateKey = format(date, 'yyyy-MM-dd');
                const hasSignals = daySignals[dateKey];
                const hasAnyData = hasSignals && (
                  hasSignals.symptoms.length > 0 ||
                  hasSignals.intercourse.length > 0 ||
                  hasSignals.mood.length > 0
                );

                return (
                  <div key={date.toISOString()} role="gridcell" aria-selected={!!isSelected}>
                  <button
                    type="button"
                    data-date={dateKey}
                    tabIndex={dateKey === focusKey ? 0 : -1}
                    onClick={() => { setFocusKey(dateKey); onSelectDate(date); }}
                    onKeyDown={(e) => onDayKeyDown(e, dateKey)}
                    aria-label={calendarDayLabel(date, {
                      type: dayType.type, isToday, logged: !!hasAnyData,
                      // The dots under the number, in words (they differ only by colour).
                      loggedKinds: hasAnyData ? [
                        hasSignals.symptoms.length > 0 && 'symptoms',
                        hasSignals.intercourse.length > 0 && 'intimacy',
                        hasSignals.mood.length > 0 && 'mood',
                      ].filter((k): k is string => !!k) : [],
                    })}
                    aria-current={isToday ? 'date' : undefined}
                    className={cn(
                      "relative w-full aspect-square flex flex-col items-center justify-center rounded-full transition-all duration-200",
                      "hover:scale-105 active:scale-95",
                      dayInfo.bgClass,
                      dayInfo.dashed && 'border-2 border-dashed border-primary/40',
                      dayInfo.type === 'predicted-ovulation' && 'border-2 border-dashed border-secondary/60',
                      isToday && dayInfo.type === 'regular' && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                      isSelected && 'ring-2 ring-foreground ring-offset-2 ring-offset-background'
                    )}
                  >
                    <span className={cn("text-sm font-semibold", dayInfo.textClass)} aria-hidden="true">
                      {format(date, 'd')}
                    </span>

                    {/* Active period pulsing dot */}
                    {dayInfo.active && (
                      <span className="absolute top-0 right-0 flex h-2.5 w-2.5" aria-hidden="true">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
                      </span>
                    )}

                    {/* Phase icons: the day's state is a shape too, not only a colour */}
                    {!dayInfo.active && (dayInfo.type === 'ovulation' || dayInfo.type === 'predicted-ovulation') && (
                      <Sparkles aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-3 w-3 text-secondary-foreground" />
                    )}
                    {!dayInfo.active && dayInfo.type === 'period' && (
                      <Droplet aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-3 w-3 text-primary-foreground fill-current" />
                    )}
                    {dayInfo.type === 'fertile' && (
                      <Heart aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-3 w-3 text-accent-foreground" />
                    )}
                    {dayInfo.type === 'pms' && (
                      <CloudRain aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-3 w-3 text-amber-600 dark:text-amber-400" />
                    )}

                    {/* Data indicator dots */}
                    {hasAnyData && (
                      <div className="absolute -bottom-1 flex gap-0.5" aria-hidden="true">
                        {hasSignals.symptoms.length > 0 && <div className="w-1.5 h-1.5 rounded-full bg-destructive" />}
                        {hasSignals.intercourse.length > 0 && <div className="w-1.5 h-1.5 rounded-full bg-primary/70" />}
                        {hasSignals.mood.length > 0 && <div className="w-1.5 h-1.5 rounded-full bg-secondary/70" />}
                      </div>
                    )}
                  </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CalendarGrid;
