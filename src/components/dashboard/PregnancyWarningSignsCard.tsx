import { useEffect, useState } from 'react';
import { Siren, Phone } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { pushAccountData, useAccountDataVersion } from '@/lib/account-data';
import { CALL_NOW, SAME_DAY, cleanPhone, maternityKey, whoToCall, type WarningSign } from '@/lib/pregnancyWarnings';
import { EARLY_PREGNANCY_144_LINE, EARLY_PREGNANCY_TODAY_LINE, showsEarlyPregnancyFlags } from '@/lib/earlyPregnancyFlags';
import { With144 } from '@/components/HelpNumbers';
import { pregnancy144Line } from '@/lib/helpNumbers';

// "When to get help straight away" near the top of the pregnancy stage
// page (lib/pregnancyWarnings.ts, NHS list, Swiss contacts), with her
// maternity unit's number saved for one-tap calling (account-synced).

export default function PregnancyWarningSignsCard({ week }: { week: number | null }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const version = useAccountDataVersion([uid ? maternityKey(uid) : null]);
  const [phone, setPhone] = useState('');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    try {
      const v = JSON.parse(localStorage.getItem(maternityKey(uid)) ?? 'null') as { phone?: string } | null;
      setPhone(typeof v?.phone === 'string' ? v.phone : '');
    } catch { setPhone(''); }
  }, [uid, version]);

  if (!uid) return null;

  const savePhone = () => {
    const p = draft.trim() === '' ? '' : cleanPhone(draft);
    if (p === null) { setError('That does not look like a phone number.'); return; }
    try { localStorage.setItem(maternityKey(uid), JSON.stringify({ phone: p })); } catch { /* kept for this visit */ }
    pushAccountData(uid, maternityKey(uid));
    setPhone(p); setEditing(false); setError(null);
  };

  const list = (items: WarningSign[]) => (
    <ul className="text-sm space-y-1 list-disc pl-4">
      {items.map(i => (
        <li key={i.id}>{i.text}{i.why && <span className="block text-xs text-muted-foreground">{i.why}</span>}</li>
      ))}
    </ul>
  );

  return (
    <Card className="p-4 space-y-3 border-l-4 border-l-primary/60" data-testid="pregnancy-warning-signs">
      <div className="flex items-center gap-2">
        <Siren className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">When to get help straight away</h3>
      </div>
      {/* 144 first (as the early-pregnancy and IVF cards). Before 12 weeks the
          early-pregnancy line below covers fainting and heavy bleeding. */}
      <p className="text-sm font-medium" data-testid="pregnancy-144"><With144 text={pregnancy144Line(week)} /></p>
      <div>
        <p className="text-xs font-semibold mb-1">Call now, day or night, if you have:</p>
        {list(CALL_NOW)}
      </div>
      {showsEarlyPregnancyFlags(week) && (
        <div data-testid="early-pregnancy-signs">
          <p className="text-xs font-semibold mb-1">In early pregnancy (before about 12 weeks):</p>
          <p className="text-sm font-medium"><With144 text={EARLY_PREGNANCY_144_LINE} /></p>
          <p className="text-sm mt-1">{EARLY_PREGNANCY_TODAY_LINE}</p>
        </div>
      )}
      <div>
        <p className="text-xs font-semibold mb-1">Get advice the same day for:</p>
        {list(SAME_DAY)}
      </div>
      <p className="text-xs text-muted-foreground">{whoToCall(week)} You are never a bother: they would rather check.</p>

      <div className="rounded-lg border p-3 space-y-2">
        {phone && !editing ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" className="tap-target gap-1.5">
              <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone className="h-3.5 w-3.5" aria-hidden="true" /> Call my maternity unit</a>
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">{phone}</span>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => { setDraft(phone); setEditing(true); }}>Change</Button>
          </div>
        ) : editing ? (
          <div className="space-y-1.5">
            <label htmlFor="maternity-phone" className="text-xs">Maternity unit phone number</label>
            <div className="flex gap-2">
              <Input id="maternity-phone" type="tel" inputMode="tel" value={draft} onChange={e => { setDraft(e.target.value); setError(null); }} placeholder="e.g. 044 123 45 67" className="h-8" />
              <Button size="sm" onClick={savePhone}>Save</Button>
            </div>
            {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          </div>
        ) : (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setDraft(''); setEditing(true); }}>
            <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Save my maternity unit's number
          </Button>
        )}
      </div>
      <p className="text-[0.625rem] text-muted-foreground">Based on the NHS list of pregnancy symptoms you need to get help for, and the NHS ectopic pregnancy and miscarriage pages (NICE NG126).</p>
    </Card>
  );
}
