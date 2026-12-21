import { DATE_FMT } from '@/lib/dateFormat';
import { Card } from '@/components/ui/card';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { onHealthDataChange } from '@/lib/data-events';
import { useUserHealthContext } from '@/hooks/useUserHealthContext';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns';
import { MIN_PERIODS_FOR_REGULAR, straw10Stage, type Straw10Stage } from '@/lib/straw10Stage';
import { HRT_BLEED_TEXT, ON_HRT_STAGE_TEXT, POST_MENOPAUSE_BLEED_TEXT, UNDER_40_TEXT } from '@/lib/bodyMap';
import { useMedicineContext } from '@/hooks/useMedicineContext';
import { Flower2, Info, MessageCircle } from 'lucide-react';

// STRAW+10 staging estimator for menopausal-mode users.
//
// STRAW+10 (Stages of Reproductive Aging Workshop, 2012 revision) is
// the clinical standard for classifying where a woman is along the
// menopause transition. We can approximate the relevant stages from
// the data Womanie already has — last period date, cycle variability,
// recent FSH, age — and surface it as a small explanatory card.
//
// We deliberately limit ourselves to the stages that map cleanly to
// patient-tracked data. -5/-4 (peak reproductive) are not interesting
// to surface in menopause mode. The postmenopause sub-stages are counted
// from her last LOGGED period (STRAW+10 durations: +1a 1 year, +1b 1 year,
// +1c 3-6 years, +2 the rest of life), so the card says "approximation".
// Bodies follow the STRAW+10 table's "descriptive characteristics" rows
// (QA 2026-12-21).

type Stage = Straw10Stage;

const STAGE_DESCRIPTION: Record<Stage, { label: string; body: string }> = {
  '-3b': {
    label: 'Late reproductive (-3b)',
    body: 'Cycles are still regular. Some subtle changes (shorter follicular phase, AMH dropping) may be detectable in labs.',
  },
  '-2': {
    label: 'Early menopausal transition (-2)',
    body: 'Cycle length variability ≥ 7 days. Hormones fluctuate more; some skipped or shorter cycles are normal.',
  },
  '-1': {
    label: 'Late menopausal transition (-1)',
    body: 'At least one stretch of 60+ days without a period. This stage usually lasts 1–3 years before the final period. Hot flushes become likely here.',
  },
  '+1a': {
    label: 'Early postmenopause (+1a)',
    body: 'The first year after your last period. Hormone levels are still changing (FSH settles only later); hot flushes and night sweats are most likely in this window.',
  },
  '+1b': {
    label: 'Early postmenopause (+1b)',
    body: 'The second year after your last period. Hormone levels are still changing, and hot flushes and night sweats are still most likely in this window.',
  },
  '+1c': {
    label: 'Early postmenopause (+1c)',
    body: 'From 2 to roughly 5–8 years after your last period. Hormone levels settle at their new level. Hot flushes ease for many women; bone and heart health become the priorities.',
  },
  '+2': {
    label: 'Late postmenopause (+2)',
    body: 'More than about 8 years after your last period. Vaginal dryness and bladder changes become more common; bone and heart health stay the priorities.',
  },
  'too-few': {
    label: 'Stage unclear',
    body: `Log at least ${MIN_PERIODS_FOR_REGULAR} periods so we can see how regular your cycles are. Lab results like FSH help refine the estimate.`,
  },
  'recent-bleed': {
    label: 'Period in the last 12 months',
    body: POST_MENOPAUSE_BLEED_TEXT,
  },
  // Medical review 2026-12-21 B2: on the Menopause page a long gap may be a break in logging.
  'gap-bleed': {
    label: 'Period after a long gap',
    body: 'If you really had no period for 12 months before this one, this counts as bleeding after menopause and should be checked by your doctor soon.',
  },
  // B1: an expected withdrawal bleed on HRT is not the red flag.
  'bleed-on-hrt': {
    label: 'Bleeding on HRT',
    body: HRT_BLEED_TEXT,
  },
  contraception: {
    label: 'Stage unclear',
    body: 'Your contraception can change or stop your bleeding, so your logged periods cannot show your stage.',
  },
  'see-doctor': {
    label: 'Worth seeing your doctor',
    body: UNDER_40_TEXT,
  },
  // Re-review B3: on HRT the Menopause page cannot read bleeds as cycles.
  'on-hrt': {
    label: 'Stage unclear',
    body: ON_HRT_STAGE_TEXT,
  },
  unknown: {
    label: 'Stage unclear',
    body: 'Log at least one period (even an estimated date) so we can stage it. Lab results like FSH help refine the estimate.',
  },
};

type Mode = 'menopause' | 'post-menopause' | string;

interface PerimenopauseStageCardProps {
  mode: Mode;
}

export default function PerimenopauseStageCard({ mode }: PerimenopauseStageCardProps) {
  const { user } = useAuth();
  const ctx = useUserHealthContext();
  const { onHrt, contraception, loaded: medsLoaded } = useMedicineContext();
  const navigate = useNavigate();
  const [periodRecords, setPeriodRecords] = useState<Array<{
    period_start_date: string;
    cycle_length: number;
  }>>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await db
      .from('period_tracking')
      .select('period_start_date, cycle_length')
      .eq('user_id', user.id)
      .order('period_start_date', { ascending: true });
    setPeriodRecords((data ?? []) as Array<{ period_start_date: string; cycle_length: number }>);
    setLoaded(true);
  }, [user]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onHealthDataChange(load), [load]);

  // Stage classification: src/lib/straw10Stage.ts (tested there).
  const result = useMemo(
    () => straw10Stage(periodRecords, { menopausalFsh: !!ctx.menopausalFsh, mode, onHrt, contraception, age: ctx.age }),
    [periodRecords, ctx.menopausalFsh, mode, onHrt, contraception, ctx.age],
  );

  if (mode !== 'menopause' && mode !== 'post-menopause') return null;
  if (!loaded || !ctx.loaded || !medsLoaded) return null;

  const def = STAGE_DESCRIPTION[result.stage];

  return (
    <Card className="p-4 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center">
          <Flower2 className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Where you are in the transition</p>
          <p className="text-[11px] text-muted-foreground">
            STRAW+10 staging from your tracked cycles{ctx.labs.fsh ? ' + FSH' : ''}
          </p>
        </div>
        <span className="text-[10px] px-2 py-1 rounded-full bg-primary/5 text-primary font-medium">
          {def.label}
        </span>
      </div>

      <p className="text-sm">{def.body}</p>

      <p className="text-[11px] text-muted-foreground mt-2 flex items-start gap-1.5">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
        <span>
          <span className="font-medium text-foreground/80">Why this stage:</span> {result.rationale}
          {result.monthsSinceLastPeriod !== null && (
            <span className="block mt-0.5">
              Last logged period: {format(parseISO(periodRecords[periodRecords.length - 1].period_start_date), DATE_FMT)}
              {' '}({result.monthsSinceLastPeriod < 1
                ? `${formatDistanceToNowStrict(parseISO(periodRecords[periodRecords.length - 1].period_start_date), { unit: 'day' })} ago`
                : `${result.monthsSinceLastPeriod} month${result.monthsSinceLastPeriod === 1 ? '' : 's'} ago`})
            </span>
          )}
        </span>
      </p>

      {!contraception && !onHrt && (
        <p className="text-[11px] text-muted-foreground mt-2">
          Using hormonal contraception or a coil? Add it to your medicines so we can read your stage correctly.
        </p>
      )}

      <p className="text-[10px] text-muted-foreground mt-2 leading-relaxed">
        Reference: STRAW+10 (2012 Workshop on the Stages of Reproductive Aging). Approximation
        from tracked data — not a clinical diagnosis. Discuss with your doctor.
      </p>

      {result.stage !== 'unknown' && result.stage !== 'too-few' && (
        <div className="flex justify-end mt-2">
          <button
            type="button"
            className="tap-target inline-flex items-center gap-1 text-[11px] text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5"
            onClick={() => {
              const q = `My tracking suggests I'm at STRAW+10 stage ${result.stage} (${def.label}). ${result.rationale} What should I expect next and what's worth discussing with my doctor?`;
              navigate(`/dashboard/ai-doctor?q=${encodeURIComponent(q)}`);
            }}
            aria-label="Ask AI about this: my menopause stage"
          >
            <MessageCircle className="h-3 w-3" />
            Ask AI about this
          </button>
        </div>
      )}
    </Card>
  );
}
