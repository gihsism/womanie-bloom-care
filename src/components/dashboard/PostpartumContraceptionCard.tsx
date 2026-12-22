import { useEffect, useId, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Baby, ListPlus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/db/client';
import { addQuestionsToNextVisit, addedLine } from '@/lib/addVisitQuestions';
import { FERTILE_FROM_WEEKS, contraceptionQuestions, lamWorks, methodRows, weeksSince } from '@/lib/postpartumContraception';

// "Getting pregnant again and contraception" on the after-birth stage page
// (lib/postpartumContraception.ts: NHS / FSRH). Nothing she ticks here is
// saved: it only shapes what the card shows right now.

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'done'; added: number; visit: string | null; full?: number } | { kind: 'error'; message: string };

export default function PostpartumContraceptionCard({ mode }: { mode: string }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const [birth, setBirth] = useState<string | null>(null);
  const [breastfeeding, setBreastfeeding] = useState(true);
  const [exclusive, setExclusive] = useState(false);
  const [noPeriods, setNoPeriods] = useState(false);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const ids = { bf: useId(), ex: useId(), np: useId() };

  useEffect(() => {
    if (!uid) return;
    try { setBirth(localStorage.getItem(`womanie_postpartum_birth_${uid}`)); } catch { /* ignore */ }
    void (async () => {
      try {
        const { data } = await db.from('birth_records').select('birth_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(1);
        const at = (data?.[0] as { birth_at?: string | null } | undefined)?.birth_at;
        if (at) setBirth(format(new Date(at), 'yyyy-MM-dd'));
      } catch { /* the device copy is enough */ }
    })();
  }, [uid]);

  const weeks = useMemo(() => weeksSince(birth), [birth]);
  const rows = useMemo(() => methodRows(weeks, breastfeeding), [weeks, breastfeeding]);
  if (!uid || mode !== 'postpartum') return null;

  const lam = breastfeeding && lamWorks({ exclusive, noPeriods }, weeks);
  const fertileSoon = weeks === null || weeks >= FERTILE_FROM_WEEKS - 1;

  const add = async () => {
    setSave({ kind: 'saving' });
    const r = await addQuestionsToNextVisit(uid, contraceptionQuestions(breastfeeding));
    setSave(r.ok ? { kind: 'done', added: r.added, visit: r.visit, full: r.full } : { kind: 'error', message: r.message });
  };

  return (
    <Card className="p-4 space-y-3" data-testid="postpartum-contraception-card">
      <div className="flex items-center gap-2">
        <Baby className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">Getting pregnant again and contraception</h3>
      </div>
      <p className="text-sm">
        You can get pregnant from about 3 weeks after the birth, even while breastfeeding and before your first period.
        {weeks !== null && (weeks >= FERTILE_FROM_WEEKS
          ? ` You are ${weeks} weeks after the birth, so this applies now.`
          : fertileSoon ? ' That is from next week for you.' : '')}
        {' '}If you do not want to get pregnant yet, use contraception before you have sex again.
      </p>

      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <label htmlFor={ids.bf} className="text-sm cursor-pointer">I am breastfeeding</label>
        <Switch id={ids.bf} checked={breastfeeding} onCheckedChange={setBreastfeeding} />
      </div>

      {breastfeeding && (
        <div className="space-y-1.5" data-testid="lam">
          <p className="text-xs font-semibold">Breastfeeding as contraception works only while all of these are true:</p>
          <div className="flex items-start gap-2">
            <Checkbox id={ids.ex} checked={exclusive} onCheckedChange={v => setExclusive(v === true)} className="mt-0.5" />
            <label htmlFor={ids.ex} className="text-xs cursor-pointer">Only breast milk, day and night: no formula, solids or dummy, no long gaps between feeds</label>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id={ids.np} checked={noPeriods} onCheckedChange={v => setNoPeriods(v === true)} className="mt-0.5" />
            <label htmlFor={ids.np} className="text-xs cursor-pointer">No period, not even spotting, since the birth</label>
          </div>
          <p className="text-xs text-muted-foreground">And your baby is under 6 months{weeks !== null ? ` (yours is ${weeks} weeks old)` : ''}.</p>
          <p className={`text-xs ${lam ? 'text-foreground' : 'font-medium text-primary'}`} aria-live="polite">
            {lam
              ? 'Then it is up to 98% effective. As soon as one of these changes, use another method.'
              : 'Not all of these are true (or the birth date is missing), so breastfeeding alone is not reliable contraception for you now.'}
          </p>
        </div>
      )}

      <div>
        <p className="text-xs font-semibold mb-1">Which methods, from when{breastfeeding ? ' (while breastfeeding)' : ''}:</p>
        <ul className="divide-y divide-border border-y border-border">
          {rows.map(r => (
            <li key={r.name} className="py-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
              <span>{r.name}{r.note && <span className="text-muted-foreground"> · {r.note}</span>}</span>
              <span className={r.ready ? 'font-medium text-primary' : 'text-muted-foreground'}>{r.when}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-muted-foreground">
        Your postnatal check (weeks 6 to 10) is a good moment to choose. Waiting at least a year before the next pregnancy gives your body time to recover.
      </p>
      <Button size="sm" variant="outline" onClick={add} disabled={save.kind === 'saving'}>
        <ListPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
        {save.kind === 'saving' ? 'Adding…' : 'Add questions for my next visit'}
      </Button>
      <div aria-live="polite">
        {save.kind === 'done' && <p className="text-xs text-muted-foreground">{addedLine(save.added, save.visit, save.full)}</p>}
        {save.kind === 'error' && <p className="text-xs text-destructive">{save.message}</p>}
      </div>
      <p className="text-[10px] text-muted-foreground">Based on NHS guidance on contraception after birth and the FSRH guideline Contraception After Pregnancy.</p>
    </Card>
  );
}
