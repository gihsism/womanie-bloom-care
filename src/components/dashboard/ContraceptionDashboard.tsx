import { useState, useEffect, useMemo, useRef } from 'react';
import { useFocusAfterSwap } from '@/hooks/useFocusAfterSwap';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { format, subDays } from 'date-fns';
import { useLocalToday } from '@/hooks/useLocalToday';
import { onHealthDataChange, emitHealthDataChange } from '@/lib/data-events';
import { updateDayNotes } from '@/lib/dayNotes';
import {
  Pill,
  Clock,
  CheckCircle2,
  Bell,
  Shield,
  AlertTriangle,
  ChevronRight,
  RefreshCcw,
  Heart,
  Info,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import { parsePillStatus, yesterdayPillUnanswered, pillPackDay, type PillStatus } from '@/lib/pillLog';
import { PILL_TYPES, DEFAULT_PILL_TYPE, ACTIVE_DAYS, isPillType, hoursLateSince, sicknessRule, RING_OUT_RULE, PATCH_OFF_RULE, EFFECTIVENESS_NOTE, type PillType } from '@/lib/missedPill';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import MissedPillGuidance from './MissedPillGuidance';
import RingPatchGuidance from './RingPatchGuidance';
import MethodDatesCard from './contraception/MethodDatesCard';
import { isMethodId, METHOD_DATES_KEY, savedRingPatchDates, type MethodDates } from '@/lib/contraceptionSchedule';
import { scrollBehavior } from '@/lib/motion';

const CONTRACEPTION_METHODS = [
  { id: 'pill', label: 'Birth Control Pill', emoji: '💊', effectiveness: '91-99%', schedule: 'Daily', description: 'Take at the same time every day for best protection.' },
  { id: 'patch', label: 'Patch', emoji: '🩹', effectiveness: '91-99%', schedule: 'Weekly', description: 'Change weekly for 3 weeks, then 1 week off.' },
  { id: 'ring', label: 'Vaginal Ring', emoji: '⭕', effectiveness: '91-99%', schedule: 'Monthly', description: 'Insert for 3 weeks, remove for 1 week.' },
  { id: 'injection', label: 'Injection (Depo)', emoji: '💉', effectiveness: '94-99%', schedule: 'Every 3 months', description: 'Get a shot every 12-13 weeks.' },
  { id: 'implant', label: 'Implant', emoji: '📍', effectiveness: '99%+', schedule: 'Every 3 years', description: 'Small rod under the skin of the arm, licensed for 3 years.' },
  { id: 'iud-hormonal', label: 'Hormonal IUD', emoji: '🔷', effectiveness: '99%+', schedule: 'Every 3-8 years', description: 'T-shaped device, lasts 3, 5 or 8 years depending on the type. Your insertion card gives the date.' },
  { id: 'iud-copper', label: 'Copper IUD', emoji: '🔶', effectiveness: '99%+', schedule: 'Every 5-10 years', description: 'Non-hormonal, lasts 5 to 10 years depending on the type. Your insertion card gives the date.' },
];

const SIDE_EFFECTS = [
  { id: 'headache', label: 'Headache', emoji: '🤕' },
  { id: 'nausea', label: 'Nausea', emoji: '🤢' },
  { id: 'mood-changes', label: 'Mood Changes', emoji: '🎭' },
  { id: 'spotting', label: 'Spotting', emoji: '🩸' },
  { id: 'breast-tenderness', label: 'Breast Tenderness', emoji: '😣' },
  { id: 'weight-change', label: 'Weight Change', emoji: '⚖️' },
  { id: 'low-libido', label: 'Low Libido', emoji: '💔' },
  { id: 'acne', label: 'Acne', emoji: '😔' },
];

interface ContraceptionDashboardProps {
  onNavigateToDoctorChat?: () => void;
}

interface SignalRow {
  signal_date: string;
  notes: string | null;
}

// Pill state encoded inside the existing daily_health_signals.notes column.
// Same surface DailyLogging.tsx already writes ("Pill: on-time" / "Pill: late" / "Pill: missed"),
// kept consistent so the two surfaces never disagree.

// "Sat 12 Dec: taken late" for one square of the 30-day pill log.
const PILL_STATUS_WORDS: Record<PillStatus, string> = { 'on-time': 'taken on time', late: 'taken late', missed: 'missed' };
function pillDayText(ymd: string, status: PillStatus | null, isToday: boolean): string {
  const day = format(new Date(`${ymd}T12:00:00`), 'EEE d MMM');
  return `${day}${isToday ? ', today' : ''}: ${status ? PILL_STATUS_WORDS[status] : 'not logged'}`;
}

function setPillInNotes(notes: string | null, status: PillStatus | null): string | null {
  // Strip any existing "Pill: ..." segment, then append the new one if non-null.
  // Split only on ". " (how notes are joined) so "BBT: 36.6°C" stays whole.
  const stripped = (notes || '')
    .split(/\.\s+|\.$/)
    .map((s) => s.trim())
    .filter((s) => s && !/^Pill:\s*(on-time|late|missed)$/i.test(s))
    .join('. ');
  if (!status) return stripped || null;
  return stripped ? `${stripped}. Pill: ${status}` : `Pill: ${status}`;
}

const lsKey = (userId: string, key: string) => `contraception:${userId}:${key}`;

function readLS<T>(userId: string, key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(lsKey(userId, key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLS(userId: string, key: string, value: unknown) {
  try {
    localStorage.setItem(lsKey(userId, key), JSON.stringify(value));
    pushAccountData(userId, lsKey(userId, key));
  } catch {
    // Quota / private mode — silently ignore.
  }
}

export default function ContraceptionDashboard({ onNavigateToDoctorChat }: ContraceptionDashboardProps) {
  const { user } = useAuth();
  const userId = user?.id;
  const { toast } = useToast();

  const [selectedMethod, setSelectedMethod] = useState<string | null>(null);
  // false on a brand-new account until she picks a method: the picker is
  // open with a question, and nothing is saved for her (Home then keeps
  // asking instead of reminding her about a pill she may not take).
  const [methodChosen, setMethodChosen] = useState(true);
  const [trackedSideEffects, setTrackedSideEffects] = useState<Set<string>>(new Set());
  const [showMethodPicker, setShowMethodPicker] = useState(false);
  const [reminderTime, setReminderTime] = useState('21:00');
  const [packStartDate, setPackStartDate] = useState<string | null>(null);
  // Which pill (combined / mini-pill type): the missed-pill rules differ.
  const [pillType, setPillType] = useState<PillType>(DEFAULT_PILL_TYPE);
  const [pillTypeSet, setPillTypeSet] = useState(false);
  const [guidance, setGuidance] = useState<{ open: boolean; hours: number; packDay: number | null }>({ open: false, hours: 0, packDay: null });
  const [ringPatchSheet, setRingPatchSheet] = useState<{ open: boolean; dates: MethodDates }>({ open: false, dates: {} });

  const [signals, setSignals] = useState<SignalRow[]>([]);
  const [isLoadingSignals, setIsLoadingSignals] = useState(true);
  // Pill history could not be read (offline...): no 0-day streak and empty 30 days.
  const [signalsFailed, setSignalsFailed] = useState(false);

  const accountVersion = useAccountDataVersion(userId ? ['method', 'sideEffects', 'reminderTime', 'packStartDate', 'pillType'].map(k => lsKey(userId, k)) : []);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(userId, userId ? ['method', 'sideEffects', 'reminderTime', 'packStartDate', 'pillType'].map(k => lsKey(userId, k)) : []);
  // ─── Persisted preferences via localStorage ───
  useEffect(() => {
    if (!userId) return;
    const storedMethod = readLS<unknown>(userId, 'method', null);
    setSelectedMethod(isMethodId(storedMethod) ? storedMethod : 'pill');
    setMethodChosen(storedMethod != null);
    if (storedMethod == null) setShowMethodPicker(true);
    setTrackedSideEffects(new Set(readLS<string[]>(userId, 'sideEffects', [])));
    setReminderTime(readLS<string>(userId, 'reminderTime', '21:00'));
    setPackStartDate(readLS<string | null>(userId, 'packStartDate', null));
    const storedType = readLS<unknown>(userId, 'pillType', null);
    setPillType(isPillType(storedType) ? storedType : DEFAULT_PILL_TYPE);
    setPillTypeSet(isPillType(storedType));
  }, [userId, accountVersion]);

  const choosePillType = (t: string) => {
    if (!userId || !isPillType(t)) return;
    setPillType(t);
    setPillTypeSet(true);
    writeLS(userId, 'pillType', t);
  };

  /** Open the what-to-do sheet for a late / missed pill due on `day`. */
  const openGuidance = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    setGuidance({
      open: true,
      hours: hoursLateSince(day, reminderTime),
      packDay: pillPackDay(packStartDate, new Date(y, m - 1, d)),
    });
  };

  // Ring / patch: hand the sheet her saved dates. The sheet never takes the
  // week from today (review 2026-12-21): it works it out from the date the
  // mistake happened, or stays on "Not sure".
  const openRingPatchGuidance = () => {
    let dates: MethodDates = {};
    if (userId && (selectedMethod === 'ring' || selectedMethod === 'patch')) {
      try { dates = savedRingPatchDates(localStorage.getItem(METHOD_DATES_KEY(userId)), selectedMethod); } catch { /* no saved dates */ }
    }
    setRingPatchSheet({ open: true, dates });
  };

  useEffect(() => {
    if (!userId || selectedMethod === null || !methodChosen) return;
    writeLS(userId, 'method', selectedMethod);
  }, [userId, selectedMethod, methodChosen]);

  useEffect(() => {
    if (!userId) return;
    writeLS(userId, 'sideEffects', Array.from(trackedSideEffects));
  }, [userId, trackedSideEffects]);

  useEffect(() => {
    if (!userId) return;
    writeLS(userId, 'reminderTime', reminderTime);
  }, [userId, reminderTime]);

  useEffect(() => {
    if (!userId) return;
    writeLS(userId, 'packStartDate', packStartDate);
  }, [userId, packStartDate]);

  // ─── Recent pill-take history from the database ───
  const loadSignals = async () => {
    if (!userId) return;
    setIsLoadingSignals(true);
    try {
      const { data, error } = await db
        .from('daily_health_signals')
        .select('signal_date, notes')
        .eq('user_id', userId)
        .gte('signal_date', format(subDays(new Date(), 60), 'yyyy-MM-dd'))
        .order('signal_date', { ascending: false });
      setSignalsFailed(!!error);
      if (!error) setSignals(((data as SignalRow[]) || []));
    } catch (e) {
      console.error('ContraceptionDashboard load error', e);
      setSignalsFailed(true);
    } finally {
      setIsLoadingSignals(false);
    }
  };

  useEffect(() => {
    loadSignals();
    return onHealthDataChange(() => loadSignals());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const currentMethod = methodChosen ? CONTRACEPTION_METHODS.find((m) => m.id === selectedMethod) : undefined;
  // Daily ticks and the pack are for the pill only; the patch and the ring
  // have change days instead (MethodDatesCard).
  const isPillBased = methodChosen && selectedMethod === 'pill';

  // Compute "today logged" + streak from real DB rows. `today` moves on at
  // midnight while the page stays open (a tick then goes to the new day).
  const today = useLocalToday();
  const todayDate = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }, [today]);
  const todayStatus = useMemo(() => {
    const row = signals.find((s) => s.signal_date === today);
    return parsePillStatus(row?.notes ?? null);
  }, [signals, today]);
  const pillsTakenToday = todayStatus !== null && todayStatus !== 'missed';

  const pillStreak = useMemo(() => {
    // Walk back from today, count consecutive days with on-time or late (missed breaks streak).
    const map = new Map<string, PillStatus>();
    signals.forEach((s) => {
      const status = parsePillStatus(s.notes);
      if (status) map.set(s.signal_date, status);
    });
    let streak = 0;
    let cursor = todayDate;
    while (true) {
      const key = format(cursor, 'yyyy-MM-dd');
      const status = map.get(key);
      if (!status || status === 'missed') break;
      streak++;
      cursor = subDays(cursor, 1);
      if (streak > 365) break; // sanity cap
    }
    return streak;
  }, [signals, todayDate]);

  // Pack day from packStartDate; default to "not started" until user marks it.
  // Cycles through 28-day packs; the same count Home uses (lib/pillLog.ts).
  const packDay = useMemo(() => pillPackDay(packStartDate, todayDate), [packStartDate, todayDate]);

  // Home asks "Yesterday's pill not ticked. Missed it?"; answer it here.
  const yesterday = format(subDays(todayDate, 1), 'yyyy-MM-dd');
  // Hormone-pill days of her pack (21/7: 21; 24/4: 24; mini-pills taken every day: 28).
  const activeDays = ACTIVE_DAYS[pillType];
  const yesterdayUnanswered = useMemo(() => !signalsFailed && yesterdayPillUnanswered(signals, packDay, todayDate, activeDays), [signals, packDay, signalsFailed, activeDays, todayDate]);

  const handleTakePill = async (status: PillStatus = 'on-time', day: string = today) => {
    if (!userId) return;
    try {
      // Keeps the day's other note segments; throws on a failed read or
      // save, so a failure shows the error toast below, never "Logged!".
      await updateDayNotes(userId, day, notes => setPillInNotes(notes, status));

      // First pill of a pack? Stamp the pack start. Not for a missed pill:
      // nothing was taken, and a pack day guessed from it would put the miss
      // in "the first week" and show emergency-contraception steps that may
      // not apply (seen live 2026-12-02). She can still tap "Start a pack".
      if (!packStartDate && day === today && status !== 'missed') setPackStartDate(today);

      emitHealthDataChange();
      // A late or missed daily pill: show what to do now, by pill type.
      if (selectedMethod === 'pill' && status !== 'on-time') openGuidance(day);
      toast({
        title: status === 'missed' ? 'Logged as missed' : '✅ Logged!',
        description: `${currentMethod?.label || 'Contraception'} marked ${status} for ${day === today ? 'today' : 'yesterday'}.`,
      });
    } catch (e) {
      console.error('handleTakePill error', e);
      toast({ title: 'Error', description: 'Failed to log. Please try again.', variant: 'destructive' });
    }
  };

  const toggleSideEffect = (id: string) => {
    setTrackedSideEffects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // "Mark as Taken" goes away once today is logged: focus moves to what
  // replaced it, not <body> (A11Y 2026-12-25).
  const trackingRef = useRef<HTMLDivElement>(null);
  useFocusAfterSwap(pillsTakenToday ? 'done' : 'todo', trackingRef);

  const handleStartNewPack = () => {
    setPackStartDate(today);
    toast({ title: 'New pack started', description: 'Pack day reset to 1.' });
  };

  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your contraception details just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }
  return (
    <div className="space-y-5">
      {/* Current Method Card */}
      <Card className="p-5 bg-gradient-to-br from-primary/5 via-secondary/5 to-accent/5">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center flex-shrink-0 text-3xl">
            {currentMethod?.emoji || '💊'}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-lg font-bold">{currentMethod?.label || 'Select Method'}</h2>
              <Badge variant="secondary" className="text-[10px]">{currentMethod?.effectiveness ?? 'Not set yet'}</Badge>
            </div>
            <p className="text-sm text-muted-foreground mb-2">{currentMethod?.description}</p>
            <Button variant="outline" size="sm" className="tap-target text-xs h-7" aria-expanded={showMethodPicker} onClick={() => setShowMethodPicker(!showMethodPicker)}>
              {showMethodPicker ? 'Close' : methodChosen ? 'Change Method' : 'Choose Method'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Method Picker */}
      {showMethodPicker && (
        <Card className="p-4" data-testid="method-picker">
          <h4 className="text-sm font-semibold mb-3">{methodChosen ? 'Select Your Method' : 'Which method do you use?'}</h4>
          {!methodChosen && (
            <p className="text-xs text-muted-foreground mb-3">Pick yours to see the right tracking: daily pill ticks, ring or patch change days, or your IUD, implant or injection dates.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {CONTRACEPTION_METHODS.map((method) => (
              <button
                key={method.id}
                type="button"
                aria-pressed={methodChosen && selectedMethod === method.id}
                onClick={() => { setSelectedMethod(method.id); setMethodChosen(true); setShowMethodPicker(false); }}
                className={cn(
                  'flex items-center gap-2 p-3 rounded-xl border text-left transition-all',
                  methodChosen && selectedMethod === method.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/50'
                )}
              >
                <span className="text-xl" aria-hidden="true">{method.emoji}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{method.label}</p>
                  <p className="text-[10px] text-muted-foreground">{method.effectiveness}</p>
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Dates she enters for the other methods (change / check / replacement). */}
      {methodChosen && isMethodId(selectedMethod) && selectedMethod !== 'pill' && userId && (
        <MethodDatesCard userId={userId} method={selectedMethod} />
      )}

      {/* Daily Tracking (pill) */}
      {isPillBased && (
        <Card className="p-4" ref={trackingRef}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Daily Tracking
            </h3>
            <Badge variant={pillsTakenToday ? 'default' : 'outline'} className="text-xs">
              {todayStatus === 'on-time' && <><span aria-hidden="true">✓ </span>Taken on time</>}
              {todayStatus === 'late' && <><span aria-hidden="true">⏰ </span>Taken late</>}
              {todayStatus === 'missed' && <><span aria-hidden="true">⚠ </span>Missed</>}
              {!todayStatus && (signalsFailed ? <><span aria-hidden="true">—</span><span className="sr-only">Today: not available</span></> : 'Not logged')}
            </Badge>
          </div>

          {!pillsTakenToday ? (
            <div className="space-y-2">
              <Button onClick={() => handleTakePill('on-time')} className="w-full gap-2 h-12 text-base" data-focus-after="done">
                <Pill className="h-5 w-5" />
                Mark as Taken
              </Button>
              <div className="flex gap-2">
                <Button onClick={() => handleTakePill('late')} variant="outline" size="sm" className="tap-target flex-1 text-xs">
                  Took it late
                </Button>
                <Button onClick={() => handleTakePill('missed')} variant="outline" size="sm" className="tap-target flex-1 text-xs">
                  Missed today
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-3 bg-secondary/10 rounded-xl outline-none" tabIndex={-1} data-focus-after="todo">
              <CheckCircle2 className="h-8 w-8 text-secondary mx-auto mb-1" />
              <p className="text-sm font-medium">All done for today!</p>
              <p className="text-xs text-muted-foreground">Great job staying consistent <span aria-hidden="true">💪</span></p>
              <Button
                variant="ghost"
                size="sm"
                className="tap-target text-[11px] h-6 mt-1"
                onClick={() => handleTakePill('missed')}
              >
                Actually, mark as missed
              </Button>
            </div>
          )}

          {yesterdayUnanswered && (
            <div className="flex items-center justify-between gap-2 mt-3 text-xs">
              <span className="text-muted-foreground">Yesterday's pill not logged</span>
              <div className="flex gap-1.5">
                <Button variant="outline" size="sm" className="tap-target h-7 text-[11px]" aria-label="I took it yesterday" onClick={() => handleTakePill('on-time', yesterday)}>
                  I took it
                </Button>
                <Button variant="outline" size="sm" className="tap-target h-7 text-[11px]" aria-label="Missed it yesterday" onClick={() => handleTakePill('missed', yesterday)}>
                  Missed it
                </Button>
              </div>
            </div>
          )}

          {selectedMethod === 'pill' && (todayStatus === 'late' || todayStatus === 'missed') && (
            <Button variant="outline" size="sm" className="tap-target w-full mt-3 text-xs gap-1.5" onClick={() => openGuidance(today)}>
              <Info className="h-3.5 w-3.5" />
              What to do after a {todayStatus} pill
            </Button>
          )}

          {/* Pill type: the late / missed rules depend on it (lib/missedPill.ts). */}
          {selectedMethod === 'pill' && (
            <div id="pill-type" className="flex items-center justify-between gap-2 mt-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Pill className="h-3.5 w-3.5" />
                Pill type{!pillTypeSet && <span className="text-primary"> · please check</span>}
              </span>
              <Select value={pillType} onValueChange={choosePillType}>
                <SelectTrigger className="tap-target h-8 w-52 text-xs" aria-label="Pill type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PILL_TYPES.map(t => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">
                      <span className="block">{t.label}</span>
                      <span className="block text-[10px] text-muted-foreground">{t.hint}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Her pill time: Home's "Today's pill not ticked yet" row waits for it. */}
          <label className="flex items-center justify-between gap-2 mt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5" />
              Pill reminder time
            </span>
            <Input
              type="time"
              value={reminderTime}
              className="h-8 w-28"
              onChange={(e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) setReminderTime(e.target.value); }}
            />
          </label>

          {/* Streak & Pack Progress */}
          <div className="grid grid-cols-2 gap-3 mt-4">
            <div className="p-3 rounded-xl bg-muted/50 text-center">
              {isLoadingSignals || signalsFailed ? (
                <p className="text-2xl font-bold text-muted-foreground"><span aria-hidden="true">—</span><span className="sr-only">{isLoadingSignals ? 'Loading' : 'Not available'}</span></p>
              ) : (
                <p className="text-2xl font-bold text-primary">{pillStreak}</p>
              )}
              <p className="text-xs text-muted-foreground">Day streak <span aria-hidden="true">🔥</span></p>
            </div>
            <div className="p-3 rounded-xl bg-muted/50">
              {packDay !== null ? (
                <>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-medium">Pack Day</p>
                    <p className="text-xs font-bold">{packDay}/28</p>
                  </div>
                  <Progress value={(packDay / 28) * 100} className="h-2" aria-label="Pack day" />
                  <div className="flex items-center justify-between mt-1">
                    <p className="text-[10px] text-muted-foreground">
                      {packDay <= activeDays ? `${activeDays - packDay + 1} active left` : `${28 - packDay + 1} placebo left`}
                    </p>
                    {packDay === 1 || packDay === 28 ? (
                      <button
                        type="button"
                        onClick={handleStartNewPack}
                        className="tap-target text-[10px] text-primary underline"
                      >
                        New pack
                      </button>
                    ) : null}
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleStartNewPack}
                  className="w-full h-full flex flex-col items-center justify-center text-xs text-muted-foreground hover:text-foreground"
                >
                  <span className="font-medium">Start a pack</span>
                  <span className="text-[10px]">Mark today as day 1</span>
                </button>
              )}
            </div>
          </div>

          {/* 30-day adherence calendar — gives a glanceable history that
              the streak number alone hides. Built from the same
              signals[] we already loaded; today's column is highlighted. */}
          {signalsFailed ? (
            <LoadFailed className="p-4 mt-4" message="We couldn't load your pill history just now. Check your connection and try again." onRetry={() => { void loadSignals(); }} />
          ) : (() => {
            const days: { date: string; status: PillStatus | null; isToday: boolean }[] = [];
            const todayKey = today;
            for (let i = 29; i >= 0; i--) {
              const d = format(subDays(todayDate, i), 'yyyy-MM-dd');
              const row = signals.find(s => s.signal_date === d);
              const status = parsePillStatus(row?.notes ?? null);
              days.push({ date: d, status, isToday: d === todayKey });
            }
            const onTime = days.filter(d => d.status === 'on-time').length;
            const late = days.filter(d => d.status === 'late').length;
            const missed = days.filter(d => d.status === 'missed').length;
            const unlogged = 30 - onTime - late - missed;
            const dotFor = (status: PillStatus | null): string => {
              if (status === 'on-time') return 'bg-foreground/70';
              if (status === 'late') return 'bg-primary/50';
              if (status === 'missed') return 'bg-destructive';
              return 'bg-muted-foreground/20';
            };
            return (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Last 30 days</span>
                  <span className="text-muted-foreground">
                    <span className="text-foreground font-medium">{onTime}</span>
                    {' on-time · '}
                    <span className="text-primary font-medium">{late}</span>
                    {' late · '}
                    <span className="text-destructive font-medium">{missed}</span>
                    {' missed'}
                  </span>
                </div>
                {/* The squares differ only by colour: each one says its day and
                    status to a screen reader (A11Y 2026-12-25). */}
                <ul className="grid grid-cols-10 sm:grid-cols-15 gap-1" aria-label="Pill log, last 30 days">
                  {days.map((d) => (
                    <li
                      key={d.date}
                      className={`aspect-square rounded-sm ${dotFor(d.status)} ${d.isToday ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : ''}`}
                      title={`${d.date}${d.status ? ` · ${d.status}` : ' · not logged'}`}
                    >
                      <span className="sr-only">{pillDayText(d.date, d.status, d.isToday)}</span>
                    </li>
                  ))}
                </ul>
                {unlogged > 0 && (
                  <p className="text-[10px] text-muted-foreground">
                    {unlogged} {unlogged === 1 ? 'day' : 'days'} not logged. Tap "Mark as Taken"
                    each day to keep the streak meaningful.
                  </p>
                )}
              </div>
            );
          })()}
        </Card>
      )}

      {/* Long-term method info */}
      {!isPillBased && currentMethod && (
        <Card className="p-4">
          <div className="flex items-center gap-3 mb-3">
            <Shield className="h-5 w-5 text-primary" />
            <div>
              <h3 className="font-semibold">{currentMethod.label}</h3>
              <p className="text-xs text-muted-foreground">{currentMethod.schedule}</p>
            </div>
          </div>
          <div className="bg-secondary/10 rounded-xl p-4 text-center">
            <p className="text-3xl font-bold text-secondary">{currentMethod.effectiveness}</p>
            <p className="text-sm text-muted-foreground">Effectiveness rate</p>
          </div>
          <p className="text-xs text-muted-foreground mt-3 text-center">
            {currentMethod.description}
          </p>
        </Card>
      )}

      {/* Refill Reminder */}
      {isPillBased && packDay !== null && (
        <Card className="p-4 border-primary/20 bg-primary/5">
          <div className="flex items-center gap-3">
            <RefreshCcw className="h-5 w-5 text-primary" />
            <div className="flex-1">
              <p className="text-sm font-medium">Refill Reminder</p>
              <p className="text-xs text-muted-foreground">
                {packDay <= activeDays ? `${28 - packDay} days until refill needed` : 'Time to get your refill'}
              </p>
            </div>
            <Button variant="outline" size="sm" className="text-xs h-7">
              <Bell className="h-3 w-3 mr-1" />
              {reminderTime}
            </Button>
          </div>
        </Card>
      )}

      {/* Side Effects Tracking */}
      <Card className="p-4">
        <h4 className="font-semibold flex items-center gap-2 mb-3">
          <Heart className="h-4 w-4 text-primary" />
          Track Side Effects
        </h4>
        <p className="text-xs text-muted-foreground mb-3">Tap any side effects you're experiencing to track them.</p>
        <div className="flex flex-wrap gap-2">
          {SIDE_EFFECTS.map((effect) => {
            const isActive = trackedSideEffects.has(effect.id);
            return (
              <button
                key={effect.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleSideEffect(effect.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border',
                  isActive ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted/50'
                )}
              >
                <span aria-hidden="true">{effect.emoji}</span>
                {effect.label}
              </button>
            );
          })}
        </div>
        {trackedSideEffects.size > 0 && (
          <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
            <Info className="h-3 w-3" />
            Tracking {trackedSideEffects.size} side effect{trackedSideEffects.size === 1 ? '' : 's'}. If severe, talk to your doctor.
          </p>
        )}
      </Card>

      {/* Important Info */}
      <Card className="p-4">
        <h4 className="font-semibold flex items-center gap-2 mb-3">
          <AlertTriangle className="h-4 w-4 text-primary" />
          Important Reminders
        </h4>
        <div className="space-y-2 text-sm">
          <div className="flex items-start gap-2">
            <span className="text-primary">•</span>
            <span>Contraception does <strong>not</strong> protect against STIs. Use condoms for STI protection.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary">•</span>
            <span>
              If you miss a pill, take it as soon as you remember. Check your pill pack instructions.
              {selectedMethod === 'pill' && (
                <>
                  {' '}
                  <button type="button" className="text-primary underline" onClick={() => openGuidance(yesterday)}>
                    Missed-pill steps for your pill
                  </button>
                </>
              )}
            </span>
          </div>
          {(selectedMethod === 'ring' || selectedMethod === 'patch') && (
            <div className="flex items-start gap-2">
              <span className="text-primary">•</span>
              <span>
                <span data-testid="ring-patch-rule">{selectedMethod === 'ring' ? RING_OUT_RULE : PATCH_OFF_RULE}</span>
                {' '}
                <button type="button" className="text-primary underline" onClick={openRingPatchGuidance} data-testid="ring-patch-steps">
                  {selectedMethod === 'ring' ? 'Steps if your ring was out or late' : 'Steps if your patch came off or was late'}
                </button>
              </span>
            </div>
          )}
          <div className="flex items-start gap-2">
            <span className="text-primary">•</span>
            <span>{EFFECTIVENESS_NOTE}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary">•</span>
            <span>Vomiting or severe diarrhoea can stop a pill working. {sicknessRule(pillType)}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary">•</span>
            <span>Some medicines can make the pill, patch, ring or implant less effective, for example rifampicin, some epilepsy medicines and St John's wort. Most antibiotics do not. Ask your pharmacist when you start a new medicine.</span>
          </div>
        </div>
      </Card>

      {(selectedMethod === 'ring' || selectedMethod === 'patch') && (
        <RingPatchGuidance
          open={ringPatchSheet.open}
          onOpenChange={(open) => setRingPatchSheet(r => ({ ...r, open }))}
          method={selectedMethod}
          dates={ringPatchSheet.dates}
        />
      )}

      {selectedMethod === 'pill' && (
        <MissedPillGuidance
          open={guidance.open}
          onOpenChange={(open) => setGuidance(g => ({ ...g, open }))}
          pillType={pillType}
          estimatedHours={guidance.hours}
          packDay={guidance.packDay}
          onChangePillType={() => {
            setGuidance(g => ({ ...g, open: false }));
            document.getElementById('pill-type')?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
          }}
        />
      )}

      {/* Doctor Chat CTA */}
      <Card
        className="p-4 bg-gradient-to-r from-primary/10 to-secondary/10 border-primary/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onNavigateToDoctorChat}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateToDoctorChat?.(); } }}
      >
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-2xl bg-primary/20 flex items-center justify-center flex-shrink-0">
            <Sparkles className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold">Questions about contraception?</h3>
            <p className="text-xs text-muted-foreground">Ask AI, then take your questions to your doctor.</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </div>
      </Card>
    </div>
  );
}
