import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { HeartHandshake, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { DATE_FMT } from '@/lib/dateFormat';
import { emitHealthDataChange } from '@/lib/data-events';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import { STAGES, breastKey, parsePrefs, type BreastPrefs } from '@/lib/breastAwareness';

// "Know what's normal for you": breast awareness on the stage page, with
// an optional monthly reminder on Home (lib/breastAwareness.ts).

/** NHS: changes to show a doctor (GP or gynaecologist). */
const CHANGES = [
  'A lump, swelling or thickening in your breast, chest or armpit',
  'A change in the size, outline or shape of your breast',
  'Skin changes: puckering, dimpling, a rash or redness',
  'Your nipple turning in, or a change in its shape',
  'Fluid from the nipple when you are not pregnant or breastfeeding, or bleeding',
  'A rash or crusting on or around the nipple',
  'Pain in your breast or armpit that does not go away',
];

export default function BreastAwarenessCard({ mode }: { mode: string }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const version = useAccountDataVersion([uid ? breastKey(uid) : null]);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(uid, [uid ? breastKey(uid) : null]);
  const [prefs, setPrefs] = useState<BreastPrefs>({ on: false, last: null });

  useEffect(() => {
    if (!uid) return;
    try { setPrefs(parsePrefs(JSON.parse(localStorage.getItem(breastKey(uid)) ?? 'null'))); } catch { setPrefs({ on: false, last: null }); }
  }, [uid, version]);

  if (!uid || !STAGES.includes(mode)) return null;
  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your breast check reminder just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }

  const save = (next: BreastPrefs) => {
    setPrefs(next);
    try { localStorage.setItem(breastKey(uid), JSON.stringify(next)); } catch { /* storage blocked: works for this visit */ }
    pushAccountData(uid, breastKey(uid));
    emitHealthDataChange();
  };

  const cycle = mode === 'menstrual-cycle' || mode === 'conception';

  return (
    <Card className="p-4 space-y-3" data-testid="breast-awareness-card">
      <div className="flex items-center gap-2">
        <HeartHandshake className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">Know what's normal for your breasts</h3>
      </div>
      <p className="text-sm">
        There is no special technique. Look at your breasts and feel them, up to your armpits and collarbone, in the shower, lying down
        or in front of a mirror, so you get to know how they usually look and feel.
        {cycle && ' They can feel lumpier and tender before your period, so checking about a week after it starts makes changes easier to notice.'}
      </p>

      <div>
        <p className="text-xs font-semibold mb-1">See your doctor if you notice:</p>
        <ul className="text-xs space-y-0.5 list-disc pl-4">
          {CHANGES.map(c => <li key={c}>{c}</li>)}
        </ul>
        <p className="text-xs text-muted-foreground mt-1">
          Most changes are not cancer, but any new change is worth getting checked soon, at any age and whenever your next screening is.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <label htmlFor="breast-reminder" className="text-sm cursor-pointer">
          Monthly reminder on Home
          <span className="block text-[11px] text-muted-foreground">
            {cycle ? 'About a week after your period starts.' : 'Once a month.'} Off unless you switch it on.
          </span>
        </label>
        <Switch id="breast-reminder" checked={prefs.on} onCheckedChange={v => save({ ...prefs, on: v })} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="gap-1" onClick={() => save({ ...prefs, last: format(new Date(), 'yyyy-MM-dd') })}>
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> I checked today
        </Button>
        {prefs.last && <span className="text-[11px] text-muted-foreground">Last check: {format(parseISO(prefs.last), DATE_FMT)}</span>}
      </div>
      <p className="text-[10px] text-muted-foreground">Based on NHS guidance on checking your breasts and on breast cancer symptoms.</p>
    </Card>
  );
}
