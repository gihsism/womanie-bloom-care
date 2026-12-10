import { useEffect, useId, useState } from 'react';
import { Sprout, ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/contexts/AuthContext';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import EvidenceNote from '@/components/research/EvidenceNote';
import { evidenceSpec } from '@/lib/evidenceTopics';
import { PREP_ITEMS, parseTicks, prepKey, progress } from '@/lib/preconception';
import { scrollBehavior } from '@/lib/motion';

// "Getting ready for pregnancy" on the trying-to-conceive stage page: a
// checklist she ticks off (lib/preconception.ts, Swiss sources there).
// Ticks are account-synced device data. Folds itself once all are done.

export default function PreconceptionCard({ mode }: { mode: string }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const version = useAccountDataVersion([uid ? prepKey(uid) : null]);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(uid, [uid ? prepKey(uid) : null]);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<boolean | null>(null);
  const baseId = useId();

  useEffect(() => {
    if (!uid) return;
    try { setTicks(parseTicks(JSON.parse(localStorage.getItem(prepKey(uid)) ?? 'null'))); } catch { setTicks({}); }
  }, [uid, version]);

  if (!uid || mode !== 'conception') return null;
  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your getting-ready list just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }

  const { done, total } = progress(ticks);
  const expanded = open ?? done < total;

  const toggle = (id: string, v: boolean) => {
    const next = { ...ticks };
    if (v) next[id] = true; else delete next[id];
    setTicks(next);
    try { localStorage.setItem(prepKey(uid), JSON.stringify(next)); } catch { /* storage blocked: kept for this visit */ }
    pushAccountData(uid, prepKey(uid));
  };

  const go = (to: string) => {
    const el = document.getElementById(to.replace(/^#/, ''));
    if (el) el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    else window.location.hash = to;
  };

  return (
    <Card className="p-4 space-y-3" data-testid="preconception-card">
      <button type="button" className="flex w-full items-center gap-2 text-left" aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
        <Sprout className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">Getting ready for pregnancy</h3>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{done} of {total} done</span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {expanded && (
        <>
          <ul className="space-y-3">
            {PREP_ITEMS.map(item => {
              const id = `${baseId}-${item.id}`;
              return (
                <li key={item.id} className="flex items-start gap-2.5">
                  <Checkbox id={id} checked={!!ticks[item.id]} onCheckedChange={v => toggle(item.id, v === true)} className="mt-0.5" />
                  <div className="min-w-0">
                    <label htmlFor={id} className={`text-sm font-medium cursor-pointer ${ticks[item.id] ? 'text-muted-foreground line-through' : ''}`}>{item.title}</label>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.body}</p>
                    {item.link && (
                      <button type="button" className="text-xs text-primary underline underline-offset-2 mt-0.5" onClick={() => go(item.link!.to)}>
                        {item.link.label}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-[10px] text-muted-foreground">
            Sources: BLV advice on nutrition before and during pregnancy, the BAG Swiss vaccination plan, Sucht Schweiz. General advice, not a replacement for your doctor's.
          </p>
          <EvidenceNote specs={[evidenceSpec('folate', mode)]} about="on folic acid" />
        </>
      )}
    </Card>
  );
}
