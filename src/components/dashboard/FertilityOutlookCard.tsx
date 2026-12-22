import { Card } from '@/components/ui/card';
import { useUserHealthContext } from '@/hooks/useUserHealthContext';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { onHealthDataChange } from '@/lib/data-events';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { outlookBottomLine, outlookSignals, type OutlookSignal, type SignalColor } from '@/lib/fertilityOutlook';
import { healthTone } from '@/lib/medical-utils';
import { Heart, Info, MessageCircle } from 'lucide-react';

// Fertility-outlook synthesis for conception mode.
//
// The AmhAgeContext card answers "how's my reserve?" and the
// CyclePredictionInsights card explains "why is the prediction
// uncertain?" — but a patient trying to conceive wants the next
// layer up: "given my age + AMH + cycle regularity, what's a
// sensible time horizon to think about?"
//
// We don't try to predict probability of conception (high-variance,
// requires intercourse timing data, and not appropriate to fake).
// What we *can* do: pull the three signals together, colour age and
// cycles (green / amber / red; AMH is shown for information only, ASRM
// 2020), and produce a short narrative that names the picture without
// overpromising. Rules: lib/fertilityOutlook.ts (QA 2026-12-22).
//
// Hidden unless mode is 'conception'. Hidden if we have neither
// age nor AMH nor cycle data — there's nothing to synthesize.

type Mode = string;

interface FertilityOutlookCardProps {
  mode: Mode;
}


const COLOR_BG: Record<SignalColor, string> = {
  // Keys are the signal's meaning; the look is the house tone (no green/yellow).
  green: healthTone.ok.badge,
  amber: healthTone.watch.badge,
  red: healthTone.alert.badge,
  muted: 'bg-muted text-muted-foreground',
};

export default function FertilityOutlookCard({ mode }: FertilityOutlookCardProps) {
  const ctx = useUserHealthContext();
  const { user } = useAuth();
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

  // The three chips and the bottom line: lib/fertilityOutlook.ts (rules and sources).
  const signals = useMemo<OutlookSignal[] | null>(() => {
    if (!ctx.loaded) return null;
    return outlookSignals(ctx.age, ctx.amhAssessment, periodRecords.map(r => r.period_start_date));
  }, [ctx, periodRecords]);

  // Hide if conception isn't the active mode, the synthesis hasn't
  // loaded, or we have literally zero of the three signals.
  if (mode !== 'conception') return null;
  if (!loaded || !ctx.loaded || !signals) return null;
  if (!signals.some(s => s.hasData)) return null;

  const bottomLine = outlookBottomLine(signals);

  return (
    <Card className="p-4 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center">
          <Heart className="h-4 w-4 text-primary" />
        </div>
        <div>
          <p className="text-sm font-semibold">Fertility outlook</p>
          <p className="text-[11px] text-muted-foreground">
            Age + ovarian reserve + cycle regularity, side by side
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
        {signals.map(s => (
          <div key={s.label} className="p-2.5 rounded-lg border bg-card">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-muted-foreground">{s.label}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border ${COLOR_BG[s.color]}`}>
                {s.value}
              </span>
            </div>
            {s.detail && <p className="text-[11px] text-muted-foreground leading-snug">{s.detail}</p>}
          </div>
        ))}
      </div>

      {bottomLine && (
        <p className="text-xs flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
          <span className="text-muted-foreground">
            <span className="font-medium text-foreground/80">Bottom line:</span>{' '}{bottomLine}
          </span>
        </p>
      )}

      <div className="flex justify-end mt-2">
        <button
          type="button"
          className="tap-target inline-flex items-center gap-1 text-[11px] text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 py-0.5"
          onClick={() => {
            const parts: string[] = [];
            if (ctx.age !== null) parts.push(`I'm ${ctx.age}`);
            if (ctx.amhAssessment) {
              parts.push(`my AMH reads ${ctx.amhAssessment.reserveLabel.replace(/_/g, ' ')} for my age`);
            }
            const cycleSignal = signals.find(s => s.label === 'Cycle regularity');
            if (cycleSignal && cycleSignal.color !== 'muted') {
              parts.push(`my cycle regularity is ${cycleSignal.value}`);
            }
            const desc = parts.length > 0 ? parts.join(', ') : 'my current data';
            const q = `Given ${desc}, what would you suggest I think about as I try to conceive?`;
            navigate(`/dashboard/ai-doctor?q=${encodeURIComponent(q)}`);
          }}
          aria-label="Ask AI about this: my fertility outlook"
        >
          <MessageCircle className="h-3 w-3" />
          Ask AI about this
        </button>
      </div>

      <p className="text-[10px] text-muted-foreground mt-2 leading-relaxed">
        Not a probability estimate. Real fertility evaluation also weighs intercourse timing, antral follicle count,
        partner factors, and prior conception history. Discuss with a fertility specialist for a complete picture.
      </p>
    </Card>
  );
}
