import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO, subDays } from 'date-fns';
import { ClipboardCheck, ListPlus, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/db/client';
import { onHealthDataChange } from '@/lib/data-events';
import { DATE_FMT } from '@/lib/dateFormat';
import { pushAccountData, useAccountDataVersion } from '@/lib/account-data';
import { addQuestionsToNextVisit, addedLine } from '@/lib/addVisitQuestions';
import EvidenceNote from '@/components/research/EvidenceNote';
import { evidenceSpec } from '@/lib/evidenceTopics';
import {
  INTERFERENCE, LEVELS, SYMPTOMS, complete, historyKey, moodPattern, parseHistory, pmsQuestions, scorePsst,
  type Answers, type CheckRecord, type Level, type PsstResult,
} from '@/lib/pmsCheck';
import type { LifeStage } from './DashboardHeader';
import { SelfHarmSteps } from '@/components/HelpNumbers';
import { selfHarmLead } from '@/lib/helpNumbers';

// "Premenstrual symptoms check" on the stage page (cycle stages): her own
// mood log compared week before vs week after the period, and the PSST
// screening questionnaire (lib/pmsCheck.ts) with a calm result, a doctor
// suggestion where it fits, the crisis lines, and the "Add questions for
// my next visit" button. The result history is kept like the EPDS one
// (device + account, user_app_data). Never a diagnosis.

const STAGES: LifeStage[] = ['menstrual-cycle', 'conception', 'contraception'];

const RESULT_TEXT: Record<PsstResult, { title: string; body: string }> = {
  pmdd: {
    title: 'Your answers match the PMDD pattern of this screening',
    body: 'PMDD (premenstrual dysphoric disorder) is a treatable condition in which premenstrual symptoms seriously affect mood and daily life. A screening is not a diagnosis: a doctor confirms it with daily ratings over at least two cycles. Please talk to your gynaecologist or family doctor about it.',
  },
  pms: {
    title: 'Your answers match moderate to severe PMS',
    body: 'Premenstrual symptoms this strong are worth talking to your gynaecologist or family doctor about: there are options that help, with and without medicines. A screening is not a diagnosis.',
  },
  none: {
    title: 'Your answers do not match moderate to severe PMS or PMDD',
    body: 'If your symptoms bother you anyway, it is still fine to ask your doctor about them.',
  },
};

function readHistory(uid: string): CheckRecord[] {
  try {
    const raw = localStorage.getItem(historyKey(uid));
    return raw ? parseHistory(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'done'; added: number; visit: string | null; full?: number } | { kind: 'error'; message: string };

export default function PmsCheckCard({ mode }: { mode: LifeStage }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const relevant = STAGES.includes(mode);
  const accountVersion = useAccountDataVersion([uid ? historyKey(uid) : null]);
  const [signals, setSignals] = useState<Array<{ signal_date: string; mood: string[] | null }>>([]);
  const [starts, setStarts] = useState<string[]>([]);
  const [history, setHistory] = useState<CheckRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [result, setResult] = useState<PsstResult | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });

  useEffect(() => { if (uid) setHistory(readHistory(uid)); }, [uid, accountVersion]);

  const load = useCallback(async () => {
    if (!uid || !relevant) return;
    try {
      const [{ data: sData }, { data: pData }] = await Promise.all([
        db.from('daily_health_signals').select('signal_date, mood').eq('user_id', uid)
          .gte('signal_date', format(subDays(new Date(), 200), 'yyyy-MM-dd')),
        db.from('period_tracking').select('period_start_date').eq('user_id', uid)
          .order('period_start_date', { ascending: false }).limit(8),
      ]);
      setSignals((sData ?? []) as Array<{ signal_date: string; mood: string[] | null }>);
      setStarts(((pData ?? []) as Array<{ period_start_date: string }>).map(r => r.period_start_date));
    } catch (e) {
      console.error('PmsCheckCard load error:', e);
    }
  }, [uid, relevant]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onHealthDataChange(load), [load]);

  const pattern = useMemo(() => moodPattern(signals, starts), [signals, starts]);
  const last = history[history.length - 1] ?? null;
  const shownResult = result ?? last?.result ?? null;
  const questions = useMemo(() => pmsQuestions(shownResult ?? 'none', pattern), [shownResult, pattern]);

  if (!relevant || !uid) return null;

  const setLevel = (id: string, v: Level) => setAnswers(a => ({ ...a, [id]: v }));

  const submit = () => {
    if (!complete(answers)) return;
    const r = scorePsst(answers);
    const next = [...history, { date: format(new Date(), 'yyyy-MM-dd'), result: r }].slice(-12);
    try { localStorage.setItem(historyKey(uid), JSON.stringify(next)); } catch { /* storage blocked: result still shows */ }
    pushAccountData(uid, historyKey(uid));
    setHistory(next);
    setResult(r);
    setOpen(false);
    setAnswers({});
    setSave({ kind: 'idle' });
  };

  const addToVisit = async () => {
    setSave({ kind: 'saving' });
    const r = await addQuestionsToNextVisit(uid, questions);
    setSave(r.ok ? { kind: 'done', added: r.added, visit: r.visit, full: r.full } : { kind: 'error', message: r.message });
  };

  const answered = Object.values(answers).filter(v => v !== undefined).length;
  const total = SYMPTOMS.length + INTERFERENCE.length;
  const suggestDoctor = (shownResult && shownResult !== 'none') || pattern?.premenstrual;

  const row = (q: { id: string; text: string }) => (
    <li key={q.id}>
      <p className="text-xs mb-1" id={`pms-${q.id}`}>{q.text}</p>
      <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-labelledby={`pms-${q.id}`}>
        {LEVELS.map(l => (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={answers[q.id] === l.value}
            onClick={() => setLevel(q.id, l.value)}
            className={`min-w-0 px-0.5 py-1.5 rounded-lg border text-[0.6875rem] transition-all ${
              answers[q.id] === l.value ? 'border-primary bg-primary/10 text-primary font-medium' : 'border-border hover:border-primary/30'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
    </li>
  );

  return (
    <Card className="p-4 mb-6" data-testid="pms-check-card">
      <div className="flex items-center gap-2 mb-1">
        <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">Premenstrual symptoms check</h3>
      </div>

      {pattern ? (
        <div className="mb-3" data-testid="pms-mood-pattern">
          <p className="text-sm">
            From your mood log ({pattern.cycles} cycle{pattern.cycles === 1 ? '' : 's'}): a low, irritable or anxious mood on{' '}
            <span className="font-semibold">{pattern.beforePct}%</span> of logged days in the week before your period, and{' '}
            <span className="font-semibold">{pattern.afterPct}%</span> in the week after it (days 4 to 10).
          </p>
          {pattern.premenstrual && (
            <p className="text-xs text-foreground/90 mt-1">
              Your mood is clearly harder in the week before your period. That is worth mentioning to your doctor, and your daily log is exactly the kind of record they use.
            </p>
          )}
          {pattern.cycles < 2 && (
            <p className="text-xs text-muted-foreground mt-1">Keep logging your mood: after two cycles the comparison is more telling.</p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground mb-3">
          Log your mood every day for two cycles and this card compares the week before your period with the week after. A daily record over two cycles is what doctors use to confirm PMDD.
        </p>
      )}

      {shownResult && !open && (
        <div className={`rounded-lg border p-3 mb-3 ${shownResult === 'none' ? 'border-border' : 'border-primary/30 bg-primary/5'}`} data-testid="pms-result" aria-live="polite">
          <p className="text-sm font-medium mb-1">{RESULT_TEXT[shownResult].title}</p>
          <p className="text-xs text-foreground/90 leading-relaxed">{RESULT_TEXT[shownResult].body}</p>
          {!result && last && <p className="text-[0.6875rem] text-muted-foreground mt-1">Check taken on {format(parseISO(last.date), DATE_FMT)}.</p>}
        </div>
      )}

      {open ? (
        <div className="space-y-4" data-testid="pms-form">
          <p className="text-xs text-muted-foreground">
            Think about your recent cycles. Do you have these symptoms starting before your period and stopping within a few days of bleeding? How strong are they?
          </p>
          <ol className="space-y-3">{SYMPTOMS.map(row)}</ol>
          <p className="text-xs font-semibold">How much do these symptoms get in the way of:</p>
          <ol className="space-y-3">{INTERFERENCE.map(row)}</ol>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={submit} disabled={answered < total}>See my result</Button>
            <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setAnswers({}); }}>Cancel</Button>
            <span className="text-[0.6875rem] text-muted-foreground">{answered} of {total} answered</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={shownResult ? 'outline' : 'default'} onClick={() => { setOpen(true); setResult(null); }}>
            {shownResult ? 'Take the check again' : 'Take the check (19 questions, about 3 minutes)'}
          </Button>
          {suggestDoctor && (
            <Button size="sm" variant="outline" onClick={addToVisit} disabled={save.kind === 'saving'}>
              <ListPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
              {save.kind === 'saving' ? 'Adding…' : 'Add questions for my next visit'}
            </Button>
          )}
        </div>
      )}
      <div aria-live="polite">
        {save.kind === 'done' && <p className="text-xs text-muted-foreground mt-2">{addedLine(save.added, save.visit, save.full)}</p>}
        {save.kind === 'error' && <p className="text-xs text-destructive mt-2">{save.message}</p>}
      </div>

      <p className="text-[0.6875rem] text-foreground/90 mt-3 leading-relaxed">
        {selfHarmLead()} <SelfHarmSteps who="your doctor" />
      </p>
      <p className="text-[0.625rem] text-muted-foreground mt-2 flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" aria-hidden="true" />
        Questions and scoring from the Premenstrual Symptoms Screening Tool (PSST; Steiner, Macdougall and Brown, 2003), a screening tool, not a diagnosis.
      </p>
      <EvidenceNote specs={[evidenceSpec('premenstrual', mode)]} about="on PMS and PMDD" />
    </Card>
  );
}
