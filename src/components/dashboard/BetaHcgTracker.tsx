import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Droplet, Plus, X, TrendingUp, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';
import { healthTone } from '@/lib/medical-utils';
import { pushAccountData, useAccountDataVersion } from '@/lib/account-data';
import { BETA_HCG_BOOSTER_NOTE, change48, hoursBetween, readBeta, sortDraws, type BetaDraw } from '@/lib/betaHcg';
import { EARLY_PREGNANCY_144_LINE, IVF_EARLY_PREGNANCY_TODAY_LINE } from '@/lib/earlyPregnancyFlags';
import { Line143, With144 } from '@/components/HelpNumbers';

// Beta hCG tracker for IVF mode: she logs each blood result after the
// transfer. What the card says comes from lib/betaHcg.ts (NICE NG126 1.8,
// QA 2026-12-22); once a result is positive it also shows the
// early-pregnancy red flags (lib/earlyPregnancyFlags.ts), because symptoms
// count for more than the numbers (NG126 1.8.3).
//
// All state lives in per-user localStorage (synced as account data).

interface BetaHcgTrackerProps {
  // The TWW / Beta phases are when this is most relevant, but we don't
  // hide the card outside them — patients may log retrospectively.
  ivfPhase?: string | null;
}

const KEY = (uid: string) => `womanie_beta_hcg_${uid}`;

const BetaHcgTracker = ({ ivfPhase }: BetaHcgTrackerProps) => {
  const { user } = useAuth();
  const userId = user?.id;
  const { toast } = useToast();
  const [draws, setDraws] = useState<BetaDraw[]>([]);
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState('');
  const [value, setValue] = useState('');

  const accountVersion = useAccountDataVersion([userId ? KEY(userId) : null]);
  useEffect(() => {
    if (!userId) return;
    try {
      const raw = localStorage.getItem(KEY(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as BetaDraw[];
        if (Array.isArray(parsed)) setDraws(parsed);
      }
    } catch {
      // Corrupt JSON — start empty.
    }
  }, [userId, accountVersion]);

  const persist = (next: BetaDraw[]) => {
    setDraws(next);
    if (!userId) return;
    try {
      localStorage.setItem(KEY(userId), JSON.stringify(next));
      pushAccountData(userId, KEY(userId));
    } catch {
      // Quota / private mode — accept in-memory state.
    }
  };

  const sorted = useMemo(() => sortDraws(draws), [draws]);
  const pairs = useMemo(
    () => sorted.slice(1).map((to, i) => ({ from: sorted[i], to, hours: Math.round(hoursBetween(sorted[i], to)), change: change48(sorted[i], to) })),
    [sorted],
  );
  const latest = sorted[sorted.length - 1] ?? null;
  const interpretation = readBeta(draws);
  const positive = !!latest && latest.value >= 5;
  const needsSupport = interpretation?.kind === 'negative' || interpretation?.kind === 'falling';

  const addDraw = () => {
    const num = parseFloat(value);
    if (!Number.isFinite(num) || num < 0) {
      toast({ variant: 'destructive', title: 'Enter a value in mIU/mL' });
      return;
    }
    if (num > 200_000) {
      toast({ variant: 'destructive', title: 'Value out of range', description: 'hCG above 200,000 mIU/mL is unusual — double-check the number.' });
      return;
    }
    const next: BetaDraw[] = [
      ...draws.filter(d => !(d.date === date && (d.time || '') === (time || ''))),
      { date, time: time || null, value: num },
    ];
    persist(next);
    setValue('');
    toast({ title: 'Beta hCG logged', description: `${num} mIU/mL on ${date}${time ? ` at ${time}` : ''}.` });
  };

  const remove = (d: BetaDraw) => {
    persist(draws.filter(x => !(x.date === d.date && (x.time || null) === (d.time || null))));
  };

  // Phase-aware tone: highlight the card when the user is in TWW or
  // beta phase, since this is exactly when they need it.
  const highlight = ivfPhase === 'tww' || ivfPhase === 'beta';

  return (
    <Card className={`p-4 space-y-3 ${highlight ? 'border-primary/30 bg-primary/5' : ''}`}>
      <div className="flex items-center justify-between">
        <h4 aria-level={3} className="font-semibold flex items-center gap-2">
          <Droplet className="h-4 w-4 text-primary" />
          Beta hCG tracker
        </h4>
        <Badge variant="outline" className="text-[0.625rem]">
          Your clinic reads the results
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground -mt-1">
        Log each blood test your clinic does after the transfer. The card shows how much the value
        changed over 48 hours. It is not a diagnosis: how you feel counts for more than the numbers.
      </p>
      <p className="text-xs text-muted-foreground" data-testid="beta-booster">{BETA_HCG_BOOSTER_NOTE}</p>

      {/* Add new draw */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end p-3 rounded-lg bg-muted/30">
        <div className="space-y-1">
          <Label htmlFor="beta-date" className="text-xs">Draw date</Label>
          <Input
            id="beta-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            max={format(new Date(), 'yyyy-MM-dd')}
            className="h-9"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="beta-time" className="text-xs">Time (optional)</Label>
          <Input
            id="beta-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="h-9"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="beta-value" className="text-xs">hCG (mIU/mL)</Label>
          <Input
            id="beta-value"
            type="number"
            inputMode="decimal"
            step="0.1"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 187"
            className="h-9"
          />
        </div>
        <Button onClick={addDraw} className="h-9 gap-1">
          <Plus className="h-3.5 w-3.5" />
          Log
        </Button>
      </div>

      {/* Interpretation */}
      {interpretation && (
        <div
          className={`flex items-start gap-2 p-3 rounded-lg border ${
            interpretation.tone === 'positive'
              ? healthTone.ok.tint
              : interpretation.tone === 'caution'
              ? healthTone.watch.tint
              : interpretation.tone === 'info'
              ? 'border-border bg-muted/30'
              : 'border-destructive/30 bg-destructive/5'
          }`}
        >
          {interpretation.tone === 'positive' ? (
            <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full flex-shrink-0 mt-1.5 ${healthTone.ok.dot}`} />
          ) : interpretation.tone === 'info' ? (
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0 text-muted-foreground" />
          ) : (
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0 text-destructive" />
          )}
          <div className="text-sm flex-1 min-w-0">
            <p className="font-medium">{interpretation.label}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{interpretation.detail}</p>
          </div>
        </div>
      )}

      {positive && (
        <div className="space-y-1 rounded-lg border border-destructive/30 p-3 text-xs" data-testid="beta-red-flags">
          <p className="font-medium"><With144 text={EARLY_PREGNANCY_144_LINE} /></p>
          <p>{IVF_EARLY_PREGNANCY_TODAY_LINE}</p>
        </div>
      )}

      {needsSupport && (
        <p className="text-xs text-muted-foreground" data-testid="beta-support">
          This can be a very hard moment. Your clinic can put you in touch with counselling, and Die Dargebotene Hand is there on <Line143 />.
        </p>
      )}

      {/* Draws list with the change between */}
      {sorted.length > 0 && (
        <div className="space-y-1">
          <h5 aria-level={4} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
            <TrendingUp className="h-3 w-3" />
            Draws ({sorted.length})
          </h5>
          <div className="space-y-1.5">
            {sorted.map((d, i) => {
              const pair = i > 0 ? pairs[i - 1] : null;
              return (
                <div key={`${d.date}-${d.time}`} className="space-y-1">
                  {pair && (
                    <div className="text-[0.625rem] text-muted-foreground pl-3 border-l-2 border-muted ml-1.5">
                      {pair.to.value >= pair.from.value ? '↑' : '↓'} {(pair.to.value / Math.max(pair.from.value, 1)).toFixed(2)}× in {pair.hours}h
                      {pair.change !== null && (
                        <> · {pair.change >= 0 ? '+' : '−'}{Math.round(Math.abs(pair.change) * 100)}% per 48h</>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs py-1 px-2 rounded bg-muted/30">
                    <span className="text-muted-foreground">
                      {d.date}{d.time ? ` · ${d.time}` : ''}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold">{d.value.toLocaleString()} mIU/mL</span>
                      <button
                        type="button"
                        onClick={() => remove(d)}
                        className="text-muted-foreground/60 hover:text-destructive"
                        aria-label="Remove this draw"
                        title="Remove this draw"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sorted.length === 0 && (
        <p className="text-xs text-muted-foreground text-center py-3">
          Your first blood test is usually about 9 to 14 days after the transfer, on the day your
          clinic gives you. Log it here.
        </p>
      )}
    </Card>
  );
};

export default BetaHcgTracker;
