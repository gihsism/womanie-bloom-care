import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { dropUpsert, isNetworkFailure, pendingEntry, queueUpsert, type PendingUpsert } from '@/lib/pendingUpserts';
import { dayLogFields, saveDayLog, type DayLogFields } from '@/lib/dayLog';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { emitHealthDataChange } from '@/lib/data-events';
import { periodStartFromFlow, type LatestPeriodRow } from '@/lib/periodFromFlow';
import { format } from 'date-fns';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { Loader2, Check } from 'lucide-react';
import type { LifeStage } from './DashboardHeader';
import { AFTER_SEX_SEGMENT, afterSexNoteParts, parseAfterSex } from '@/lib/unexpectedBleeding';
import { CLOTS_SEGMENT, SOAKED_SEGMENT, bleedingNoteParts, parseBleeding } from '@/lib/heavyPeriods';
import { LIMITED_SEGMENT, PAIN_MAX, PAIN_SEGMENT, painNoteParts, painWord, parsePain } from '@/lib/periodPain';

interface DailyLoggingProps {
  selectedMode: LifeStage;
  /** The Log sheet already says "Log today"; don't repeat a heading under it. */
  hideTitle?: boolean;
}

const SYMPTOM_OPTIONS = [
  'Cramps', 'Headache', 'Bloating', 'Breast tenderness', 'Back pain',
  'Fatigue', 'Nausea', 'Acne', 'Insomnia', 'Cravings',
  'Dizziness', 'Hot flashes', 'Joint pain', 'Anxiety',
];

// Menopause stages also log night sweats (read by "Your symptoms over time").
const MENOPAUSE_SYMPTOM_OPTIONS = [...SYMPTOM_OPTIONS, 'Night sweats'];

const MOOD_OPTIONS = [
  { emoji: '😊', label: 'Happy', value: 'happy' },
  { emoji: '😌', label: 'Calm', value: 'calm' },
  { emoji: '😐', label: 'Neutral', value: 'neutral' },
  { emoji: '😔', label: 'Sad', value: 'sad' },
  { emoji: '😤', label: 'Irritable', value: 'irritable' },
  { emoji: '😰', label: 'Anxious', value: 'anxious' },
  { emoji: '🥰', label: 'Loving', value: 'loving' },
  { emoji: '😴', label: 'Tired', value: 'tired' },
];

const FLOW_OPTIONS = [
  { label: 'None', value: 'none', color: 'bg-muted' },
  { label: 'Spotting', value: 'spotting', color: 'bg-pink-200' },
  { label: 'Light', value: 'light', color: 'bg-pink-300' },
  { label: 'Medium', value: 'medium', color: 'bg-pink-400' },
  { label: 'Heavy', value: 'heavy', color: 'bg-pink-500' },
];

// Postpartum bleeding (lochia) progresses bright-red → pink/brown →
// yellow/clear over 4-6 weeks. Tracking it day-to-day lets the user
// see the expected colour shift and catches re-bleeding (sudden
// bright red after a few days of fading) which can flag retained
// placenta or activity overdone.
const LOCHIA_OPTIONS = [
  { label: 'None', value: 'none' },
  { label: 'Spotting', value: 'spotting' },
  { label: 'Light red', value: 'light-red' },
  { label: 'Heavy red', value: 'heavy-red' },
  { label: 'Pink/brown', value: 'pink-brown' },
  { label: 'Yellow/clear', value: 'yellow-clear' },
];

const DISCHARGE_OPTIONS = [
  { label: 'None', value: 'none' },
  { label: 'Dry', value: 'dry' },
  { label: 'Sticky', value: 'sticky' },
  { label: 'Creamy', value: 'creamy' },
  { label: 'Watery', value: 'watery' },
  { label: 'Egg white', value: 'ewcm' },
];

interface QuickLogData {
  moods: string[];
  symptoms: string[];
  periodFlow: string;
  discharge: string;
  // Mode-specific quick fields
  lhTest: string;
  intercourse: string;
  pillTaken: string;
  medicationTaken: string;
  hotFlashCount: string;
  basalTemp: string;
  // Cross-mode: hours slept (numeric) + perceived quality (1-5).
  // Sleep disruption is the #1 menopause complaint, insomnia is
  // common in pregnancy, and poor sleep affects fertility — so it
  // shows on every mode that uses this form.
  sleepHours: string;
  sleepQuality: string;
  // Postpartum-only: lochia colour/intensity bucket.
  lochia: string;
  // Cycle stages: period pain 0-10 ('' = not logged) and whether it kept
  // her from her usual things (lib/periodPain.ts).
  pain: string;
  painLimited: boolean;
  // Heavy-period signs on a bleeding day (lib/heavyPeriods.ts).
  soaked: boolean;
  clots: boolean;
  // Bleeding after sex (lib/unexpectedBleeding.ts).
  afterSex: boolean;
  notes: string;
}

const dailyLogKey = (day: string) => `daily_health_signals:${day}`;

/** The form's fields from a saved day (the notes' encoded segments parsed back out). */
function formFromRow(existing: { notes?: string | null; mood?: string[] | null; symptoms?: string[] | null; discharge?: string | null }): Partial<QuickLogData> {
  // Parse the encoded segments out of `notes` so reopening the
  // form mid-day repopulates BBT / LH / Pill / Medication / Hot
  // flashes / Flow / Sleep. Without this, saving a second time
  // (e.g. just to log mood) would clobber notes with whatever's
  // in the form — silently dropping the rest of the day's
  // structured logs.
  const notes: string = existing.notes ?? '';
  const flow = notes.match(/Flow:\s*(spotting|light|medium|heavy)/i)?.[1] ?? '';
  const lhTest = notes.match(/LH test:\s*(not-tested|positive|negative|peak)/i)?.[1] ?? '';
  const intercourse = notes.match(/Intercourse:\s*(no|yes-protected|yes-unprotected)/i)?.[1] ?? '';
  const pillTaken = notes.match(/Pill:\s*(on-time|late|missed)/i)?.[1] ?? '';
  const medication = notes.match(/Medication:\s*(all-on-time|late|missed)/i)?.[1] ?? '';
  const hotFlashCount = notes.match(/Hot flashes:\s*(\d+)/i)?.[1] ?? '';
  const bbt = notes.match(/BBT:\s*(\d+(?:\.\d+)?)/i)?.[1] ?? '';
  const sleepHours = notes.match(/Sleep:\s*(\d+(?:\.\d+)?)\s*h/i)?.[1] ?? '';
  const sleepQuality = notes.match(/Sleep quality:\s*([1-5])\/5/i)?.[1] ?? '';
  const lochia = notes.match(/Lochia:\s*(none|spotting|light-red|heavy-red|pink-brown|yellow-clear)/i)?.[1] ?? '';
  const painEntry = parsePain(notes);
  const bleedingEntry = parseBleeding(notes);
  const afterSex = parseAfterSex(notes);
  // What remains after stripping the encoded segments is the
  // user's freeform note. Each segment is separated by `. ` per
  // handleSave's join, so split on that, drop matches, rejoin.
  // Split only on ". " (how handleSave joins parts) so decimals like
  // "BBT: 36.6°C" or "Sleep: 7.5h" are not cut into stray fragments.
  const freeform = notes
    .split(/\.\s+|\.$/)
    .map(s => s.trim())
    .filter(s =>
      s &&
      !/^Flow:\s*(spotting|light|medium|heavy)$/i.test(s) &&
      !/^LH test:\s*(not-tested|positive|negative|peak)$/i.test(s) &&
      !/^Intercourse:\s*(no|yes-protected|yes-unprotected)$/i.test(s) &&
      !/^Pill:\s*(on-time|late|missed)$/i.test(s) &&
      !/^Medication:\s*(all-on-time|late|missed)$/i.test(s) &&
      !/^Hot flashes:\s*\d+$/i.test(s) &&
      !/^BBT:\s*\d+(?:\.\d+)?\s*°?\s*[CF]?$/i.test(s) &&
      !/^Sleep:\s*\d+(?:\.\d+)?h$/i.test(s) &&
      !/^Sleep quality:\s*[1-5]\/5$/i.test(s) &&
      !/^Lochia:\s*(none|spotting|light-red|heavy-red|pink-brown|yellow-clear)$/i.test(s) &&
      !PAIN_SEGMENT.test(s) &&
      !LIMITED_SEGMENT.test(s) &&
      !SOAKED_SEGMENT.test(s) &&
      !CLOTS_SEGMENT.test(s) &&
      !AFTER_SEX_SEGMENT.test(s)
    )
    .join('. ');

  return {
    moods: existing.mood || [],
    symptoms: existing.symptoms || [],
    discharge: existing.discharge || 'none',
    periodFlow: flow || 'none',
    lhTest,
    intercourse,
    pillTaken,
    medicationTaken: medication,
    hotFlashCount,
    basalTemp: bbt,
    sleepHours,
    sleepQuality,
    lochia,
    pain: painEntry.score === null ? '' : String(painEntry.score),
    painLimited: painEntry.limited,
    soaked: bleedingEntry.soaked,
    clots: bleedingEntry.clots,
    afterSex,
    notes: freeform,
  };
}


const DailyLogging = ({ selectedMode, hideTitle = false }: DailyLoggingProps) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [data, setData] = useState<QuickLogData>({
    moods: [], symptoms: [], periodFlow: 'none', discharge: 'none',
    lhTest: '', intercourse: '', pillTaken: '', medicationTaken: '',
    hotFlashCount: '', basalTemp: '', sleepHours: '', sleepQuality: '', lochia: '', pain: '', painLimited: false, soaked: false, clots: false, afterSex: false, notes: '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  // The day as this form loaded it (or last saved it): saves are merged
  // against it on the server, so what another card or device saved to the
  // day meanwhile is kept (QA 2026-12-22 lost updates).
  const baseRef = useRef<{ day: string; fields: DayLogFields | null } | null>(null);
  // The offline-queued log the form was filled from (or last queued). If
  // PendingSync has sent it by the time she saves, the server holds it, so
  // it is what her save is merged against: something she then removed
  // must go, not come back.
  const queuedRef = useRef<{ day: string; queuedAt: string; row: Record<string, unknown> } | null>(null);
  const flowLabelId = useId();
  const painLabelId = useId();
  // Screen readers: each set of choice buttons is a named group, and the
  // chosen discharge is announced as pressed (QA 2026-12-10).
  const moodLabelId = useId();
  const dischargeLabelId = useId();
  const symptomsLabelId = useId();
  const lochiaLabelId = useId();
  const painLimitedId = useId();
  const soakedId = useId();
  const clotsId = useId();
  const afterSexId = useId();

  const loadTodaysData = useCallback(async () => {
    try {
      if (!user) return;
      const today = format(new Date(), 'yyyy-MM-dd');
      // A log saved on this phone while offline and not sent yet is newer
      // than what the server has, so it is what the form shows.
      let queuedEntry: PendingUpsert | null = null;
      try { queuedEntry = pendingEntry(localStorage, user.id, dailyLogKey(today)); } catch { queuedEntry = null; }
      const queued = queuedEntry?.row ?? null;
      const { data: fromServer } = queued ? { data: null } : await db
        .from('daily_health_signals')
        .select('*')
        .eq('user_id', user.id)
        .eq('signal_date', today)
        .maybeSingle();
      const existing = (queued ?? fromServer) as { notes?: string | null; mood?: string[] | null; symptoms?: string[] | null; discharge?: string | null } | null;

      // What the form shows now is what a save is merged against (lib/dayLog.ts).
      queuedRef.current = queuedEntry ? { day: today, queuedAt: queuedEntry.queuedAt, row: queuedEntry.row } : null;
      baseRef.current = { day: today, fields: queuedEntry ? (queuedEntry.base as DayLogFields | null | undefined) ?? null : dayLogFields(fromServer as Record<string, unknown> | null) };
      if (existing) setData(prev => ({ ...prev, ...formFromRow(existing) }));
    } catch (error) {
      console.error('Error loading today data:', error);
    }
  }, [user]);

  // Load on mount and again when auth resolves — with the old
  // mount-only effect, a user whose session loaded after first render
  // never got today's log hydrated.
  useEffect(() => {
    loadTodaysData();
  }, [loadTodaysData]);

  const toggleMood = (mood: string) => {
    setData(prev => ({
      ...prev,
      moods: prev.moods.includes(mood) ? prev.moods.filter(m => m !== mood) : [...prev.moods, mood],
    }));
    setSaved(false);
  };

  const toggleSymptom = (symptom: string) => {
    setData(prev => ({
      ...prev,
      symptoms: prev.symptoms.includes(symptom) ? prev.symptoms.filter(s => s !== symptom) : [...prev.symptoms, symptom],
    }));
    setSaved(false);
  };

  const update = <K extends keyof QuickLogData>(field: K, value: QuickLogData[K]) => {
    setData(prev => ({ ...prev, [field]: value }));
    setSaved(false);
  };

  // True when a period start was saved for today.
  const logPeriodStartFromFlow = async (userId: string, today: string): Promise<boolean> => {
    if (!['menstrual-cycle', 'conception'].includes(selectedMode) || !['light', 'medium', 'heavy'].includes(data.periodFlow)) return false;
    try {
      const { data: latest, error: readError } = await db
        .from('period_tracking')
        .select('period_start_date, period_end_date, cycle_length')
        .eq('user_id', userId)
        .order('period_start_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (readError) return false;
      const start = periodStartFromFlow({ mode: selectedMode, flow: data.periodFlow, today, latest: (latest as LatestPeriodRow | null) ?? null });
      if (!start) return false;
      const { error: insertError } = await db.from('period_tracking').insert({
        user_id: userId,
        period_start_date: start.start,
        period_end_date: null,
        cycle_length: start.cycleLength,
      });
      return !insertError;
    } catch {
      return false;
    }
  };

  const handleSave = async () => {
    setIsLoading(true);
    try {
      if (!user) throw new Error('Not authenticated');
      const today = format(new Date(), 'yyyy-MM-dd');

      const noteParts = [
        data.periodFlow !== 'none' && `Flow: ${data.periodFlow}`,
        data.lhTest && `LH test: ${data.lhTest}`,
        data.intercourse && `Intercourse: ${data.intercourse}`,
        data.pillTaken && `Pill: ${data.pillTaken}`,
        data.medicationTaken && `Medication: ${data.medicationTaken}`,
        data.hotFlashCount && `Hot flashes: ${data.hotFlashCount}`,
        // °C by default (Swiss users); a reading typed in °F (above 50) keeps its unit.
        data.basalTemp && `BBT: ${data.basalTemp}°${parseFloat(data.basalTemp) > 50 ? 'F' : 'C'}`,
        data.sleepHours && `Sleep: ${data.sleepHours}h`,
        data.sleepQuality && `Sleep quality: ${data.sleepQuality}/5`,
        data.lochia && `Lochia: ${data.lochia}`,
        // Kept even on a stage without the field, so switching stage never drops it.
        ...painNoteParts(data.pain, data.painLimited),
        // Only on a bleeding day: unticking the flow drops them.
        ...(['light', 'medium', 'heavy'].includes(data.periodFlow) ? bleedingNoteParts(data.soaked, data.clots) : []),
        ...afterSexNoteParts(data.afterSex),
        data.notes,
      ].filter(Boolean).join('. ');

      const row = {
        user_id: user.id,
        signal_date: today,
        mood: data.moods.length > 0 ? data.moods : null,
        discharge: data.discharge !== 'none' ? data.discharge : null,
        symptoms: data.symptoms.length > 0 ? data.symptoms : null,
        notes: noteParts || null,
      };
      let base = baseRef.current?.day === today ? baseRef.current.fields : null;
      const q = queuedRef.current?.day === today ? queuedRef.current : null;
      if (q) {
        let still: PendingUpsert | null = null;
        try { still = pendingEntry(localStorage, user.id, dailyLogKey(today)); } catch { still = null; }
        if (!still || still.queuedAt !== q.queuedAt) base = dayLogFields(q.row); // sent meanwhile
      }
      const { user_id: _u, signal_date: _d, ...next } = row;
      const result = await saveDayLog(today, base, next);

      if (!result.ok && (result.network || isNetworkFailure(null))) {
        // No connection: keep it on the phone; PendingSync sends it when
        // she is back online (merged against the same base). Not an error
        // for her, but she is told.
        const queue = queueUpsert(localStorage, user.id, {
          key: dailyLogKey(today), table: 'daily_health_signals', row, onConflict: 'user_id,signal_date', base: base as Record<string, unknown> | null,
        });
        const mine = queue.find(e => e.key === dailyLogKey(today));
        queuedRef.current = mine ? { day: today, queuedAt: mine.queuedAt, row } : null;
        setSaved(true);
        toast({ title: 'Saved on this phone', description: "No connection right now. It will sync when you're back online." });
        return;
      }
      if (!result.ok) throw new Error('Failed to save');
      // Saved: a log queued offline for today is in it now (it was the
      // form's starting point), so it must not be sent again later.
      try { dropUpsert(localStorage, user.id, dailyLogKey(today)); } catch { /* storage unavailable */ }
      queuedRef.current = null;
      baseRef.current = { day: today, fields: result.row };
      // Show the day as saved, with anything merged in from elsewhere.
      setData(prev => ({ ...prev, ...formFromRow(result.row) }));
      // A flow in the cycle stages starts a period today (lib/periodFromFlow):
      // Home's "Period late? Log it if it started" opens this log.
      const periodStarted = await logPeriodStartFromFlow(user.id, today);
      setSaved(true);
      toast({
        title: 'Saved',
        description: periodStarted
          ? 'Today is logged, with today as your period start. You can change it on the cycle calendar.'
          : 'Today is logged.',
      });
      emitHealthDataChange();
    } catch (error) {
      console.error('Error saving:', error);
      toast({ title: 'Error', description: 'Failed to save', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  // Show cycle-relevant fields
  const showFlow = ['menstrual-cycle', 'pre-menstrual', 'contraception', 'conception'].includes(selectedMode);
 // Period pain: the stages that log a period flow (lib/periodPain.ts).
  const showPain = showFlow;
  const showDischarge = ['menstrual-cycle', 'conception', 'pre-menstrual'].includes(selectedMode);
  const showLH = selectedMode === 'conception';
  const showIntercourse = selectedMode === 'conception';
  const showPill = selectedMode === 'contraception';
  const showMedication = selectedMode === 'ivf';
  const showHotFlashes = selectedMode === 'menopause' || selectedMode === 'post-menopause';
  const showBBT = selectedMode === 'conception' || selectedMode === 'menstrual-cycle';
  // Postpartum bleeding (lochia) only matters in the active recovery
  // window. Birth date lives in localStorage — read it to decide
  // whether to show this field. If we can't find it or the user is
  // > 6 weeks postpartum, the field hides itself.
  const showLochia = (() => {
    if (selectedMode !== 'postpartum') return false;
    if (!user?.id) return false;
    try {
      const raw = window.localStorage.getItem(`womanie_postpartum_birth_${user.id}`);
      if (!raw) return true; // show it anyway — better than burying it
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return true;
      const days = Math.floor((Date.now() - d.getTime()) / (24 * 60 * 60 * 1000));
      return days >= 0 && days <= 56; // 8 weeks gives a buffer past the 6-week clinical window
    } catch {
      return true;
    }
  })();

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          {!hideTitle && <h3 className="text-base font-semibold">Today's Quick Log</h3>}
          <p className="text-xs text-muted-foreground">{format(new Date(), WEEKDAY_DAY_MONTH_FMT)}</p>
        </div>
        {saved && (
          <Badge variant="outline" className="text-primary border-primary/30 gap-1">
            <Check aria-hidden="true" className="h-3 w-3" /> Saved
          </Badge>
        )}
      </div>

      <div className="space-y-5">
        {/* Mood — emoji tap */}
        <div>
          <Label id={moodLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">How are you feeling?</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={moodLabelId}>
            {MOOD_OPTIONS.map(m => (
              <button
                key={m.value}
                onClick={() => toggleMood(m.value)}
                aria-pressed={data.moods.includes(m.value)}
                className={`flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl border transition-all text-center ${
                  data.moods.includes(m.value)
                    ? 'border-primary bg-primary/10 scale-105'
                    : 'border-border hover:border-primary/30'
                }`}
              >
                <span className="text-lg" aria-hidden="true">{m.emoji}</span>
                <span className="text-[0.625rem]">{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Period flow — tap to select */}
        {showFlow && (
          <div>
            <Label id={flowLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">Period flow</Label>
            <div className="flex gap-1.5 sm:gap-2" role="group" aria-labelledby={flowLabelId}>
              {FLOW_OPTIONS.map(f => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={data.periodFlow === f.value}
                  onClick={() => update('periodFlow', f.value)}
                  className={`flex-1 min-w-0 px-0.5 py-2 rounded-lg border text-[0.6875rem] sm:text-xs font-medium transition-all ${
                    data.periodFlow === f.value
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:border-primary/30'
                  }`}
                >
                  <div className={`w-3 h-3 rounded-full mx-auto mb-1 ${f.color}`} />
                  {f.label}
                </button>
              ))}
            </div>
            {['light', 'medium', 'heavy'].includes(data.periodFlow) && (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Checkbox id={soakedId} checked={data.soaked} onCheckedChange={v => update('soaked', v === true)} />
                  <label htmlFor={soakedId} className="text-xs cursor-pointer">
                    Soaked a pad or tampon within 2 hours, or bled through to clothes or bedding
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox id={clotsId} checked={data.clots} onCheckedChange={v => update('clots', v === true)} />
                  <label htmlFor={clotsId} className="text-xs cursor-pointer">
                    Clots about 2.5 cm or bigger
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Period pain 0-10, and whether it kept her from her usual things */}
        {showPain && (
          <div>
            <Label id={painLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
              Period pain{data.pain !== '' ? `: ${data.pain}/10, ${painWord(Number(data.pain))}` : ''}
            </Label>
            <div className="grid grid-cols-11 gap-1" role="group" aria-labelledby={painLabelId}>
              {Array.from({ length: PAIN_MAX + 1 }, (_, n) => String(n)).map(n => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={data.pain === n}
                  aria-label={`${n} out of 10, ${painWord(Number(n))}`}
                  onClick={() => update('pain', data.pain === n ? '' : n)}
                  className={`min-w-0 py-2 rounded-lg border text-xs font-medium tabular-nums transition-all ${
                    data.pain === n
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border hover:border-primary/30'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-[0.625rem] text-muted-foreground mt-1" aria-hidden="true">
              <span>No pain</span><span>Worst imaginable</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Checkbox
                id={painLimitedId}
                checked={data.painLimited}
                onCheckedChange={v => update('painLimited', v === true)}
              />
              <label htmlFor={painLimitedId} className="text-xs cursor-pointer">
                It kept me from my usual things today (work, school, plans)
              </label>
            </div>
            {/* Not in "Before first period": a stage for young girls. */}
            {selectedMode !== 'pre-menstrual' && (
            <div className="mt-1.5 flex items-center gap-2">
              <Checkbox
                id={afterSexId}
                checked={data.afterSex}
                onCheckedChange={v => update('afterSex', v === true)}
              />
              <label htmlFor={afterSexId} className="text-xs cursor-pointer">
                Bleeding after sex
              </label>
            </div>
            )}
          </div>
        )}

        {/* Lochia (postpartum bleeding) — first 6-8 weeks only */}
        {showLochia && (
          <div>
            <Label id={lochiaLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
              Lochia (postpartum bleeding)
            </Label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={lochiaLabelId}>
              {LOCHIA_OPTIONS.map(l => (
                <button
                  key={l.value}
                  type="button"
                  aria-pressed={data.lochia === l.value}
                  onClick={() => update('lochia', data.lochia === l.value ? '' : l.value)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-all ${
                    data.lochia === l.value
                      ? 'border-primary bg-primary/10 font-semibold'
                      : 'border-border hover:border-primary/30'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <p className="text-[0.625rem] text-muted-foreground mt-1.5">
              Heavy red lasting past week 2, or new bright red after fading, is worth a call to your provider.
            </p>
          </div>
        )}

        {/* Discharge — tap to select */}
        {showDischarge && (
          <div>
            <Label id={dischargeLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">Discharge</Label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={dischargeLabelId}>
              {DISCHARGE_OPTIONS.map(d => (
                <button
                  key={d.value}
                  aria-pressed={data.discharge === d.value}
                  onClick={() => update('discharge', d.value)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-all ${
                    data.discharge === d.value
                      ? 'border-primary bg-primary/10 font-semibold'
                      : 'border-border hover:border-primary/30'
                  }`}
                >
                  {d.label}
                  {d.value === 'ewcm' && <span aria-hidden="true"> 🥚</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Symptoms — tap checkboxes */}
        <div>
          <Label id={symptomsLabelId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">Symptoms</Label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={symptomsLabelId}>
            {(showHotFlashes ? MENOPAUSE_SYMPTOM_OPTIONS : SYMPTOM_OPTIONS).map(s => (
              <button
                key={s}
                onClick={() => toggleSymptom(s)}
                aria-pressed={data.symptoms.includes(s)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-all ${
                  data.symptoms.includes(s)
                    ? 'border-primary bg-primary/10 font-semibold text-primary'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Mode-specific quick fields */}
        {(showLH || showIntercourse || showPill || showMedication || showHotFlashes || showBBT) && (
          <div className="grid grid-cols-2 gap-3">
            {showLH && (
              <div className="space-y-1.5">
                <Label className="text-xs">LH Test</Label>
                <Select value={data.lhTest} onValueChange={(v) => update('lhTest', v)}>
                  <SelectTrigger aria-label="LH Test" className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="not-tested">Not tested</SelectItem>
                    <SelectItem value="negative">Negative</SelectItem>
                    <SelectItem value="positive">Positive!</SelectItem>
                    <SelectItem value="peak">Peak</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {showIntercourse && (
              <div className="space-y-1.5">
                <Label className="text-xs">Intercourse</Label>
                <Select value={data.intercourse} onValueChange={(v) => update('intercourse', v)}>
                  <SelectTrigger aria-label="Intercourse" className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">No</SelectItem>
                    <SelectItem value="yes-protected">Yes (protected)</SelectItem>
                    <SelectItem value="yes-unprotected">Yes (unprotected)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {showPill && (
              <div className="space-y-1.5">
                <Label className="text-xs">Pill taken?</Label>
                <Select value={data.pillTaken} onValueChange={(v) => update('pillTaken', v)}>
                  <SelectTrigger aria-label="Pill taken?" className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="on-time">On time</SelectItem>
                    <SelectItem value="late">Late</SelectItem>
                    <SelectItem value="missed">Missed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {showMedication && (
              <div className="space-y-1.5">
                <Label className="text-xs">Medication</Label>
                <Select value={data.medicationTaken} onValueChange={(v) => update('medicationTaken', v)}>
                  <SelectTrigger aria-label="Medication" className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all-on-time">All on time</SelectItem>
                    <SelectItem value="late">Late</SelectItem>
                    <SelectItem value="missed">Missed dose</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {showHotFlashes && (
              <div className="space-y-1.5">
                <Label className="text-xs">Hot flashes today</Label>
                <Input aria-label="Hot flashes today" type="number" placeholder="0" className="h-9" value={data.hotFlashCount} onChange={(e) => update('hotFlashCount', e.target.value)} />
              </div>
            )}
            {showBBT && (
              <div className="space-y-1.5">
                <Label className="text-xs">Basal temp (°C)</Label>
                <Input aria-label="Basal temp (°C)" type="number" step="0.01" inputMode="decimal" placeholder="36.5" className="h-9" value={data.basalTemp} onChange={(e) => update('basalTemp', e.target.value)} />
              </div>
            )}
          </div>
        )}

        {/* Sleep — shown for every mode. Hours + a 1-5 quality rating,
            both optional so users can log just one. */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Sleep (hours)</Label>
            <Input aria-label="Sleep (hours)"
              type="number"
              step="0.5"
              min="0"
              max="24"
              placeholder="7.5"
              className="h-9"
              value={data.sleepHours}
              onChange={(e) => update('sleepHours', e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Sleep quality</Label>
            <Select value={data.sleepQuality} onValueChange={(v) => update('sleepQuality', v)}>
              <SelectTrigger aria-label="Sleep quality" className="h-9"><SelectValue placeholder="Rate 1–5" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">😩 1 — Terrible</SelectItem>
                <SelectItem value="2">😪 2 — Poor</SelectItem>
                <SelectItem value="3">😐 3 — OK</SelectItem>
                <SelectItem value="4">🙂 4 — Good</SelectItem>
                <SelectItem value="5">😴 5 — Great</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Optional note */}
        <div>
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Notes (optional)</Label>
          <Input aria-label="Notes (optional)"
            placeholder="Anything else to note today..."
            value={data.notes}
            onChange={(e) => update('notes', e.target.value)}
            className="h-9"
          />
        </div>

        <Button onClick={handleSave} className="w-full" disabled={isLoading}>
          {isLoading ? (
            <><Loader2 aria-hidden="true" className="h-4 w-4 mr-2 animate-spin" />Saving...</>
          ) : saved ? (
            <><Check aria-hidden="true" className="h-4 w-4 mr-2" />Saved — tap to update</>
          ) : (
            'Save today\'s log'
          )}
        </Button>
      </div>
    </Card>
  );
};

export default DailyLogging;
