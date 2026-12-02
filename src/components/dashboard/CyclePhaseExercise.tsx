import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Activity, Info } from 'lucide-react';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { onHealthDataChange } from '@/lib/data-events';
import { differenceInDays, parseISO } from 'date-fns';
import type { LifeStage } from './DashboardHeader';

// Phase-aware movement / exercise focus for cycle modes. The
// research on cycle-syncing workouts has nuance — claims of huge
// performance shifts often overpromise — but there ARE real
// physiological reasons to vary intensity and recovery. We frame
// this conservatively as "what tends to feel best" rather than
// prescriptive performance optimisation.
//
// Evidence (checked 2026-12-02): a meta-analysis of 78 studies found
// performance at most trivially lower in the early follicular phase
// (around the period) and no basis for general phase-by-phase training
// rules; it advises going by how each woman responds (McNulty 2020, Sports
// Med, PMID 32661839). A 2023 review found no effect of cycle phase on
// strength or resistance-training gains (Colenso-Semple, PMID 37033884).
// So the card names what many women notice, not "peak" windows. Removed
// as unsourced: "strength gains track best", "coordination is at its
// sharpest", "peak day for PRs", ice baths / omega-3 recovery, "heat
// more than ice", "tissues are slightly stiffer", "reduce volume by
// 20-30%". Heat for period cramps: NHS "Period pain".
//
// Hides unless we can classify the current cycle phase.

type Phase = 'menstrual' | 'follicular' | 'ovulation' | 'luteal';

interface PhaseGuidance {
  label: string;
  description: string;
  focus: string[];
  tone: string;
  rationale: string;
}

const GUIDANCE: Record<Phase, PhaseGuidance> = {
  menstrual: {
    label: 'Menstrual phase',
    description: 'Days 1–5: lower hormones, often lower energy. Listen to what you can.',
    focus: [
      'Gentle walks, yoga, stretching — most accessible options',
      'Lighter strength if you feel up to it',
      'Avoid high-intensity HIIT if cramping is significant',
      'Heat (a hot-water bottle or warm compress) can ease cramps',
    ],
    tone: 'bg-primary/10 text-primary',
    rationale: 'Estrogen + progesterone are both low. Energy varies — there\'s no medal for pushing through real cramps; light movement often helps more than rest or intensity.',
  },
  follicular: {
    label: 'Follicular phase',
    description: 'Post-period, rising estrogen. Energy often returns.',
    focus: [
      'Heavy lifting / progressive overload if you feel good',
      'A good time to try something new if your energy is up',
      'HIIT and intensity-focused conditioning',
      'Build back up gradually if you went lighter during your period',
    ],
    tone: 'bg-foreground/5 text-foreground/80',
    rationale: 'Estrogen rises through this phase. Studies have not found clear training benefits in any one phase (reviews 2020, 2023); go by how you feel.',
  },
  ovulation: {
    label: 'Ovulation',
    description: 'Estrogen peak. Train as you feel.',
    focus: [
      'Train as usual if you feel well; no need to change your plan',
      'Usual recovery: sleep, food, rest days',
      'Note: collagen turnover changes near ovulation — be mindful of ACL/ankle on lateral sports if you have injury history',
      'Hydrate well — high estrogen + warm weather can hit harder',
    ],
    tone: 'bg-secondary/20 text-secondary-foreground',
    rationale: 'Estrogen peaks shortly before ovulation. Reviews do not show a reliable strength or performance peak at this point; some studies link this time with more knee-ligament injuries, so take care if you have an injury history.',
  },
  luteal: {
    label: 'Luteal phase',
    description: 'Progesterone climbs then drops. Energy and recovery shift.',
    focus: [
      'Steady-state cardio (zone 2) feels easier than the same work at sprint pace',
      'Strength is still useful — work submaximal, focus on form',
      // Round 10: "+ magnesium" removed (ACOG: mixed evidence for PMS); the
      // 5 days before a period is the PMS window in ACOG's definition.
      'The 5 days or so before your period (when PMS is common): ease off if you need to, prioritise sleep',
      'Hot environment + intensity is harder — body temperature is already elevated by ~0.3 °C',
      'Stretching + mobility work if it helps you feel good',
    ],
    tone: 'bg-primary/5 text-primary/90',
    rationale: 'Progesterone elevates core body temperature and resting heart rate; perceived effort at the same intensity is higher. Strength stays mostly intact; some women find hard sessions tougher in the last week.',
  },
};

const RELEVANT_MODES: LifeStage[] = [
  'menstrual-cycle', 'conception', 'contraception',
];

interface Props {
  mode: LifeStage;
}

interface PeriodRow {
  period_start_date: string;
  cycle_length: number | null;
}

const LUTEAL_LEN = 14;
const MENSTRUAL_LEN = 5;

function classifyPhase(periods: PeriodRow[]): { phase: Phase; day: number } | null {
  if (periods.length === 0) return null;
  const sorted = [...periods].sort(
    (a, b) => Date.parse(b.period_start_date) - Date.parse(a.period_start_date)
  );
  const last = sorted[0];
  const lastStart = parseISO(last.period_start_date);
  const day = differenceInDays(new Date(), lastStart);
  const cycleLength = last.cycle_length ?? 28;
  if (day < 0 || day >= cycleLength + 14) return null;
  if (day < MENSTRUAL_LEN) return { phase: 'menstrual', day: day + 1 };
  const ovulationDay = cycleLength - LUTEAL_LEN;
  if (day >= ovulationDay - 1 && day <= ovulationDay + 1) return { phase: 'ovulation', day: day + 1 };
  if (day < ovulationDay - 1) return { phase: 'follicular', day: day + 1 };
  return { phase: 'luteal', day: day + 1 };
}

export default function CyclePhaseExercise({ mode }: Props) {
  const { user } = useAuth();
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await db
      .from('period_tracking')
      .select('period_start_date, cycle_length')
      .eq('user_id', user.id)
      .order('period_start_date', { ascending: false })
      .limit(3);
    setPeriods((data ?? []) as PeriodRow[]);
    setLoaded(true);
  }, [user]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onHealthDataChange(load), [load]);

  const current = useMemo(() => classifyPhase(periods), [periods]);

  if (!RELEVANT_MODES.includes(mode)) return null;
  if (!loaded) return null;
  if (!current) return null;

  const g = GUIDANCE[current.phase];

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-2">
        <Activity className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Movement for your phase</h3>
        <Badge variant="outline" className={`text-[10px] ml-auto ${g.tone}`}>
          {g.label}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{g.description}</p>

      <ul className="space-y-1.5 mb-3">
        {g.focus.map((line, i) => (
          <li key={i} className="text-xs text-foreground/90 flex items-start gap-1.5">
            <span className="text-primary mt-0.5">·</span>
            <span className="leading-snug">{line}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
        <span>
          <span className="font-medium text-foreground/80">Why this works:</span> {g.rationale}
        </span>
      </p>

      <p className="text-[10px] text-muted-foreground mt-2 leading-relaxed">
        Individual response varies — these are tendencies, not rules. If you feel great on a
        day this card calls a recovery day, train. Listen to your body first.
      </p>
    </Card>
  );
}
