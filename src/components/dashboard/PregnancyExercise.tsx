import { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Activity, Info, AlertCircle } from 'lucide-react';
import { trimesterForWeek } from '@/lib/pregnancyWeeks';
import { With144 } from '@/components/HelpNumbers';
import { pregnancy144Line } from '@/lib/helpNumbers';
import { EARLY_PREGNANCY_144_LINE, showsEarlyPregnancyFlags } from '@/lib/earlyPregnancyFlags';

// Trimester-aware movement guidance for pregnancy mode.
// Conservative — defers to clinician on the always-cleared question.
// Mirrors PregnancyNutrition for symmetry.

interface Props {
  weeksPregnant: number;
}

interface PhaseTips {
  label: string;
  description: string;
  yes: string[];
  caution: string[];
  rationale: string;
}

const T1: PhaseTips = {
  label: 'First trimester',
  description: 'Weeks 0–13. Nausea and fatigue often dominate; consistency beats intensity.',
  yes: [
    'Walking — the most reliable habit if energy is low',
    'Continue what you did pre-pregnancy at slightly lower intensity',
    'Strength training — moderate weight, normal range of motion is fine',
    'Yoga (skip hot yoga and deep twists)',
    'Swimming — feels easier on the body',
  ],
  caution: [
    'Skip if you have spotting, cramping, or your provider has flagged any concern',
    'No new sports or extreme intensity — pregnancy isn\'t the time for unfamiliar movement',
    'Hot tubs / saunas / hot yoga — heat exposure best avoided',
    'Contact sports / high fall risk (skiing, climbing, horseback) typically stopped here',
  ],
  rationale: 'No good evidence that moderate exercise harms early pregnancy in low-risk women. ACOG (2020) and the WHO advise at least 150 minutes of moderate activity a week unless your doctor advises otherwise; the Swiss BLV suggests about 30 minutes a day.',
};

const T2: PhaseTips = {
  label: 'Second trimester',
  description: 'Weeks 14–26. Often the energy sweet spot. Body changes start to affect mechanics.',
  yes: [
    'Walking, prenatal yoga, swimming, stationary bike — all reliable',
    'Strength training continues — modify exercises for the changing centre of gravity',
    'Pelvic floor exercises: in trials they lowered the chance of leaking urine late in pregnancy and after the birth (Cochrane 2020)',
    'Stretching for hip flexors + hamstrings (relaxin loosens joints — work range, not extremes)',
    'From about week 20, keep exercises lying flat on your back short',
  ],
  caution: [
    'Avoid moves that require lying flat on your back for more than a minute or two',
    'Modify or skip deep abdominal work; diastasis recti starts to develop',
    'Joint laxity rises — be careful with lunges, deep squats, sudden directional changes',
    'Drink enough — blood volume rises by about 40–50% and you sweat sooner',
  ],
  rationale: 'Relaxin loosens ligaments to prepare the pelvis; the trade-off is increased risk of strain. From about week 20 the growing womb can press on a large vein when you lie flat on your back, which can make you dizzy; change position if it does (ACOG 2020).',
};

const T3: PhaseTips = {
  label: 'Third trimester',
  description: 'Weeks 27–40. Goal is comfortable preparation for labour, not performance.',
  yes: [
    'Walking — still the highest-leverage option',
    'Prenatal yoga + breathing practice (many find it helps them relax)',
    'Swimming — buoyancy is a huge relief for back / pelvis',
    'Cat-cow, hip openers, gentle squats (comfortable for back and hips)',
    'Continue pelvic floor work — both contraction AND relaxation matter',
    'Perineal massage from about week 34 lowered tears and episiotomies in trials, mainly in a first vaginal birth (ask your midwife how)',
  ],
  caution: [
    'Heart rate isn\'t a great gauge anymore — use perceived effort (talk test)',
    'Avoid moves with high fall risk; balance is shifted',
    'Round ligament pain is normal but worsens with sudden movement / lifting',
    'Stop if you feel dizzy, short of breath, contractions, or any leaking fluid',
  ],
  rationale: 'Comfort matters more than fitness gains now. Staying active in pregnancy is linked to fewer caesarean and assisted births (ACOG 2020, observational studies).',
};

const ALWAYS_STOP_AND_CALL = [
  'Vaginal bleeding',
  'Regular painful contractions',
  'Fluid leaking from the vagina',
  'Severe shortness of breath before exertion',
  'Chest pain',
  'Calf swelling or pain (DVT risk)',
  'Decreased fetal movement (≥ 28 weeks)',
];

export default function PregnancyExercise({ weeksPregnant }: Props) {
  const tips = useMemo(() => {
    const t = trimesterForWeek(weeksPregnant);
    return t === 1 ? T1 : t === 2 ? T2 : T3;
  }, [weeksPregnant]);

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-2">
        <Activity className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Movement in pregnancy</h3>
        <Badge variant="outline" className="text-[10px] ml-auto">{tips.label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{tips.description}</p>

      <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1.5">Generally fine</p>
      <ul className="space-y-1 mb-3">
        {tips.yes.map((line, i) => (
          <li key={i} className="text-xs text-foreground/90 flex items-start gap-1.5">
            <span className="text-muted-foreground mt-0.5">·</span>
            <span className="leading-snug">{line}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11px] uppercase tracking-wide text-destructive mb-1.5">Pause or modify</p>
      <ul className="space-y-1 mb-3">
        {tips.caution.map((line, i) => (
          <li key={i} className="text-xs text-foreground/90 flex items-start gap-1.5">
            <span className="text-destructive/70 mt-0.5">·</span>
            <span className="leading-snug">{line}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
        <span>
          <span className="font-medium text-foreground/80">Why this matters:</span> {tips.rationale}
        </span>
      </p>

      <details className="mt-3 border-t border-border/40 pt-3">
        <summary className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 text-red-600" />
          Stop and call your provider if…
        </summary>
        <ul className="mt-2 space-y-1">
          {ALWAYS_STOP_AND_CALL.map((line, i) => (
            <li key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
              <span className="text-red-600 mt-0.5">·</span>
              <span className="leading-snug">{line}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] font-medium" data-testid="exercise-144">
          <With144 text={pregnancy144Line(weeksPregnant)} />
          {showsEarlyPregnancyFlags(weeksPregnant) && <> <With144 text={EARLY_PREGNANCY_144_LINE} /></>}
        </p>
      </details>

      <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed">
        Guidance is general. Pregnancies with placenta previa, preeclampsia, twins, IVF
        considerations, or any cervical issue may need a much more conservative plan —
        defer to your provider's specific instructions.
      </p>
    </Card>
  );
}
