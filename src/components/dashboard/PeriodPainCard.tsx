import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO, subDays } from 'date-fns';
import { Activity, ListPlus, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/db/client';
import { emitHealthDataChange, onHealthDataChange } from '@/lib/data-events';
import { DAY_MONTH_FMT, WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';
import { parseQuestions, UNSCHEDULED_VISIT_ID } from '@/lib/visitQuestions';
import {
  PAIN_MAX, SEVERE_PAIN, mergePainQuestions, painQuestions, painWord, summarisePeriodPain,
  type SignalNoteRow,
} from '@/lib/periodPain';
import { bleedingQuestions, summariseBleeding } from '@/lib/heavyPeriods';
import type { LifeStage } from './DashboardHeader';

// "Your period pain": the worst pain she logged around each of her last
// periods (Today's log -> Period pain), whether it kept her from her usual
// things, and, when it is severe or limiting period after period, a calm
// nudge to raise it with her gynaecologist plus a button that puts neutral
// questions on "Questions to bring" (visit_questions), like the HRT
// questions on the menopause page. All logic in lib/periodPain.ts.
//
// Also the heavy-period signs she ticks on bleeding days (soaked through
// within 2 hours, clots of 2.5 cm or more) and periods longer than 7
// bleeding days, per period (lib/heavyPeriods.ts), with the same nudge.
//
// Hides itself until she has logged a pain score or ticked a heavy sign.

const STAGES: LifeStage[] = ['menstrual-cycle', 'conception', 'contraception', 'pre-menstrual'];
const SCAN_DAYS = 240;

type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'done'; added: number; visit: string | null }
  | { kind: 'error'; message: string };

export default function PeriodPainCard({ mode }: { mode: LifeStage }) {
  const { user } = useAuth();
  const [signals, setSignals] = useState<SignalNoteRow[]>([]);
  const [starts, setStarts] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const relevant = STAGES.includes(mode);

  const load = useCallback(async () => {
    if (!user || !relevant) return;
    try {
      const cutoff = format(subDays(new Date(), SCAN_DAYS), 'yyyy-MM-dd');
      const [{ data: sData }, { data: pData }] = await Promise.all([
        db.from('daily_health_signals')
          .select('signal_date, notes')
          .eq('user_id', user.id)
          .gte('signal_date', cutoff),
        db.from('period_tracking')
          .select('period_start_date')
          .eq('user_id', user.id)
          .order('period_start_date', { ascending: false })
          .limit(10),
      ]);
      setSignals((sData ?? []) as SignalNoteRow[]);
      setStarts(((pData ?? []) as Array<{ period_start_date: string }>).map(r => r.period_start_date));
    } catch (e) {
      console.error('PeriodPainCard load error:', e);
    } finally {
      setLoaded(true);
    }
  }, [user, relevant]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onHealthDataChange(load), [load]);

  const summary = useMemo(() => summarisePeriodPain(signals, starts), [signals, starts]);
  const bleeding = useMemo(() => summariseBleeding(signals, starts), [signals, starts]);
  // The bleeding part shows once she ticked a heavy-period sign; flow days alone stay on the calendar.
  const bleedingShown = bleeding.periods.some(p => p.soakedDays + p.clotDays > 0) || bleeding.heavyPeriods > 0;
  const questions = useMemo(
    () => [...(summary.hasData ? painQuestions(summary) : []), ...bleedingQuestions(bleeding)],
    [summary, bleeding],
  );

  if (!relevant || !loaded || (!summary.hasData && !bleedingShown)) return null;

  const addToVisit = async () => {
    if (!user) return;
    setSave({ kind: 'saving' });
    const resp = await fetch('/api/me/appointments?upcoming=true')
      .then(r => (r.ok ? r.json() : { appointments: [] }))
      .catch(() => ({ appointments: [] }));
    const apts = Array.isArray(resp?.appointments) ? resp.appointments : [];
    const next = apts.find((a: { scheduled_at: string }) => Date.parse(a.scheduled_at) > Date.now()) as
      | { id: string | number; scheduled_at: string }
      | undefined;
    // A booked visit gets the questions (her doctor there sees them);
    // without one they wait in the unscheduled list for the next booking.
    const appointmentId = next ? String(next.id) : UNSCHEDULED_VISIT_ID;
    const { data, error } = await db.from('visit_questions')
      .select('questions')
      .eq('user_id', user.id)
      .eq('appointment_id', appointmentId)
      .maybeSingle();
    if (error) {
      setSave({ kind: 'error', message: 'Could not reach your questions list. Check your connection and try again.' });
      return;
    }
    const existing = parseQuestions((data as { questions?: unknown } | null)?.questions);
    const { list, added, changed } = mergePainQuestions(existing, questions);
    if (changed) {
      const { error: upErr } = await db.from('visit_questions').upsert(
        { user_id: user.id, appointment_id: appointmentId, questions: JSON.stringify(list), updated_at: new Date().toISOString() },
        { onConflict: 'user_id,appointment_id' },
      );
      if (upErr) {
        setSave({ kind: 'error', message: 'Could not save. Check your connection and try again.' });
        return;
      }
      emitHealthDataChange();
    }
    setSave({ kind: 'done', added, visit: next ? format(parseISO(next.scheduled_at), WEEKDAY_DAY_MONTH_FMT) : null });
  };

  const { periods, otherPainDays, raise } = summary;
  const title = summary.hasData && bleedingShown ? 'Your period pain and bleeding' : summary.hasData ? 'Your period pain' : 'Heavy period signs';

  return (
    <Card className="p-4 mb-6" data-testid="period-pain-card">
      <div className="flex items-center gap-2 mb-1">
        <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">{title}</h3>
      </div>
      {summary.hasData && (<>
      <p className="text-[11px] text-muted-foreground mb-3">
        The worst pain you logged around each period (from 2 days before to day 7), newest first.
      </p>

      {periods.length > 0 ? (
        <ul className="space-y-2 mb-3">
          {periods.map(p => {
            const worst = p.worst;
            const severe = worst !== null && worst >= SEVERE_PAIN;
            return (
              <li key={p.start}>
                <div className="flex items-baseline justify-between text-xs mb-0.5">
                  <span>Period from {format(parseISO(p.start), DAY_MONTH_FMT)}</span>
                  <span className={`tabular-nums ${severe ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
                    {worst === null ? 'no score' : `${worst}/10, ${painWord(worst)}`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                  <div
                    className={`h-full rounded-full ${severe ? 'bg-primary' : 'bg-primary/50'}`}
                    style={{ width: `${((worst ?? 0) / PAIN_MAX) * 100}%` }}
                  />
                </div>
                {p.limitedDays > 0 && (
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Kept you from your usual things on {p.limitedDays} day{p.limitedDays === 1 ? '' : 's'}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mb-3">
          {summary.worstAny !== null && (
            <p className="text-sm mb-1">
              Worst pain logged: <span className="font-semibold tabular-nums">{summary.worstAny}/10, {painWord(summary.worstAny)}</span>
              <span className="text-muted-foreground"> ({summary.scoredDays} day{summary.scoredDays === 1 ? '' : 's'} logged)</span>
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Log your period start on the calendar and your pain shows here period by period.
          </p>
        </div>
      )}

      {otherPainDays > 0 && (
        <p className="text-xs mb-3">
          You also logged pain of 4/10 or more on {otherPainDays} day{otherPainDays === 1 ? '' : 's'} outside your period.
        </p>
      )}

      {raise ? (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 mb-3">
          <p className="text-sm font-medium mb-1">Worth raising with your gynaecologist</p>
          <p className="text-xs text-foreground/90 leading-relaxed">
            Period pain that is severe, keeps you from your usual things, or comes on other days too is common,
            but it is not something you have to put up with. There are treatments, and sometimes there is a cause,
            such as endometriosis, that is worth looking into. Your pain diary helps your doctor see the pattern.
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
          Keep logging on period days: if the pain is often 7/10 or more, or keeps you from your usual things,
          that is worth raising with your gynaecologist.
        </p>
      )}
      </>)}

      {bleedingShown && (
        <div data-testid="heavy-period-signs">
          {summary.hasData && <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">Bleeding</h4>}
          <ul className="space-y-1 mb-3">
            {bleeding.periods.slice(0, 6).map(p => (
              <li key={p.start} className="text-xs flex flex-wrap justify-between gap-x-2">
                <span>Period from {format(parseISO(p.start), DAY_MONTH_FMT)}</span>
                <span className={p.signs.length ? 'font-semibold text-primary' : 'text-muted-foreground'}>
                  {p.signs.length ? p.signs.join(', ') : `${p.bleedingDays} bleeding day${p.bleedingDays === 1 ? '' : 's'}, no heavy signs`}
                </span>
              </li>
            ))}
          </ul>
          {bleeding.raise ? (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 mb-3">
              <p className="text-sm font-medium mb-1">Heavy periods are worth a conversation</p>
              <p className="text-xs text-foreground/90 leading-relaxed">
                Soaking through within 2 hours, clots of 2.5 cm or more, or bleeding for more than 7 days, period after
                period, are signs of heavy periods. They are common and treatable, and they can lower your iron, so it is
                worth asking your gynaecologist about them and about an iron (ferritin) check.
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
              If these signs come back period after period, that is worth raising with your gynaecologist.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={raise || bleeding.raise ? 'default' : 'outline'} onClick={addToVisit} disabled={save.kind === 'saving'}>
          <ListPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
          {save.kind === 'saving' ? 'Adding…' : 'Add questions for my next visit'}
        </Button>
      </div>
      <div aria-live="polite">
        {save.kind === 'done' && (
          <p className="text-xs text-muted-foreground mt-2">
            {save.added === 0
              ? 'These questions are already in your Questions to bring.'
              : `Added ${save.added} ${save.added === 1 ? 'question' : 'questions'} to Questions to bring${save.visit ? ` for your visit on ${save.visit}` : ''}.`}
          </p>
        )}
        {save.kind === 'error' && <p className="text-xs text-destructive mt-2">{save.message}</p>}
      </div>

      <p className="text-[10px] text-muted-foreground mt-3 flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" aria-hidden="true" />
        Sudden, very strong pain, or pain with fever, fainting or unusual bleeding: get help the same day
        (your doctor, or 144 in an emergency). Based on NHS guidance on period pain and heavy periods, and NICE guidance on endometriosis and heavy menstrual bleeding.
      </p>
    </Card>
  );
}
