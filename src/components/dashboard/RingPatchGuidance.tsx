import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertTriangle, ShieldCheck, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import {
  ringPatchGuidance, ringPatchWeek, type RingPatchMethod, type RingPatchSituation, type RingPatchWeek,
} from '@/lib/missedPill';
import { cycleDayOn, cycleStartTooOld, localDay, type MethodDates } from '@/lib/contraceptionSchedule';

// The "what to do now" sheet after a ring was out / a patch came off or was
// changed late. Rules and the source quotes: src/lib/missedPill.ts (Swiss
// IENK flowchart 8.2026, pages 5-7, the same 48-hour limit as UK CoSRH /
// FSRH guidance for a ring out / patch off). IENK asks for the week the
// mistake HAPPENED, so the week is never taken from today (independent
// review 2026-12-21, blocker 1): it starts as "Not sure" (which flags
// emergency contraception) and is worked out from the date she enters when
// her cycle start is saved; today's cycle day is only shown as a hint.

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  method: RingPatchMethod;
  /** Her saved ring / patch dates (cycle start, schedule), or {} . */
  dates: MethodDates;
  /** Today (yyyy-MM-dd); defaults to the device day. */
  today?: string;
}

type Choice = { id: string; label: string; amount: number };

const SITUATIONS: Record<RingPatchMethod, { id: RingPatchSituation; label: string }[]> = {
  ring: [
    { id: 'out', label: 'Ring was out' },
    { id: 'worn-long', label: 'Same ring in too long' },
    { id: 'late-start', label: 'Ring-free week too long' },
  ],
  patch: [
    { id: 'out', label: 'Patch off or changed late' },
    { id: 'late-start', label: 'Patch-free week too long' },
  ],
};

// Representative amounts: hours for 'out' and 'late-start', days for 'worn-long'.
const CHOICES: Record<RingPatchSituation, { legend: string; choices: Choice[] }> = {
  out: {
    legend: 'For how long?',
    choices: [
      { id: 'lt48', label: 'Less than 48 h', amount: 24 },
      { id: '48plus', label: '48 h or more', amount: 60 },
    ],
  },
  'worn-long': {
    legend: 'How long has this ring been in?',
    choices: [
      { id: '3-4w', label: 'More than 3, up to 4 weeks', amount: 25 },
      { id: '4-5w', label: 'More than 4, up to 5 weeks', amount: 32 },
      { id: '5w-plus', label: 'More than 5 weeks', amount: 40 },
    ],
  },
  'late-start': {
    legend: 'How much longer than 7 days?',
    choices: [
      { id: 'lt24', label: 'Less than 1 day (under 8 days off)', amount: 12 },
      { id: '24plus', label: '1 day or more (8 days off or more)', amount: 36 },
    ],
  },
};

const FIRST_PATCH: { id: string; label: string; value: boolean | null }[] = [
  { id: 'yes', label: 'Yes', value: true },
  { id: 'no', label: 'No', value: false },
  { id: 'unsure', label: 'Not sure', value: null },
];

const WEEKS: { id: string; label: string; week: RingPatchWeek }[] = [
  { id: 'w1', label: 'Week 1', week: 1 },
  { id: 'w2', label: 'Week 2', week: 2 },
  { id: 'w3', label: 'Week 3', week: 3 },
  { id: 'unsure', label: 'Not sure', week: null },
];

function Pills({ legend, items, value, onPick }: { legend: string; items: { id: string; label: string }[]; value: string | null; onPick: (id: string) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-medium mb-1">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {items.map(c => (
          <button
            key={c.id}
            type="button"
            aria-pressed={value === c.id}
            onClick={() => onPick(c.id)}
            className={cn(
              'tap-target px-2.5 py-1 rounded-full border text-xs',
              value === c.id ? 'border-primary bg-primary/10 text-primary font-medium' : 'border-border hover:bg-muted/50',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function RingPatchGuidance({ open, onOpenChange, method, dates, today = localDay(new Date()) }: Props) {
  const [situation, setSituation] = useState<RingPatchSituation>('out');
  const [choice, setChoice] = useState<string | null>(null);
  const [weekChoice, setWeekChoice] = useState('unsure');
  const [eventDate, setEventDate] = useState('');
  const [first, setFirst] = useState<string | null>(null);
  useEffect(() => {
    if (open) { setSituation('out'); setChoice(null); setWeekChoice('unsure'); setEventDate(''); setFirst(null); }
  }, [open]);

  const todayDay = cycleDayOn(dates, today);
  const firstValue = FIRST_PATCH.find(f => f.id === first)?.value ?? null;
  // A late first patch after the patch-free week is the late-start case (IENK p. 7 note).
  const routed: RingPatchSituation = method === 'patch' && situation === 'out' && firstValue === true ? 'late-start' : situation;
  const picked = CHOICES[routed].choices.find(c => c.id === choice) ?? null;
  const pickedWeek = WEEKS.find(w => w.id === weekChoice)?.week ?? null;
  const g = useMemo(
    () => (picked ? ringPatchGuidance(method, situation, picked.amount, pickedWeek, method === 'patch' ? firstValue : null) : null),
    [method, situation, picked, pickedWeek, firstValue],
  );
  const needsWeek = routed === 'out' && choice === '48plus';
  const safe = g ? g.risk === 'none' || g.risk === 'low' : true;
  const name = method === 'ring' ? 'Vaginal ring' : 'Patch';

  const staleStart = eventDate !== '' && cycleStartTooOld(dates, eventDate);
  const onDate = (v: string) => {
    setEventDate(v);
    const w = ringPatchWeek(cycleDayOn(dates, v));
    setWeekChoice(w == null ? 'unsure' : `w${w}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto" data-testid="ring-patch-guidance">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {safe
              ? <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
              : <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />}
            {g ? g.title : method === 'ring' ? 'Ring out or late' : 'Patch off or late'}
          </DialogTitle>
          <DialogDescription className="text-xs">{name} · what to do now</DialogDescription>
        </DialogHeader>

        <Pills
          legend="What happened?"
          items={SITUATIONS[method]}
          value={situation}
          onPick={id => { setSituation(id as RingPatchSituation); setChoice(null); }}
        />
        {method === 'patch' && situation === 'out' && (
          <Pills
            legend="Was this the first patch after your patch-free week?"
            items={FIRST_PATCH}
            value={first}
            onPick={id => { setFirst(id); setChoice(null); }}
          />
        )}
        <Pills legend={CHOICES[routed].legend} items={CHOICES[routed].choices} value={choice} onPick={setChoice} />
        {needsWeek && (
          <div className="space-y-2">
            {dates.cycleStart && dates.schedule !== 'own' && (
              <div className="space-y-1">
                <label htmlFor="ring-patch-date" className="text-xs font-medium">
                  {method === 'ring' ? 'On which day did the ring come out?' : 'On which day did the patch come off, or the change fall due?'}
                </label>
                <Input id="ring-patch-date" type="date" value={eventDate} max={today} onChange={e => onDate(e.target.value)} />
              </div>
            )}
            <Pills
              legend={method === 'ring'
                ? 'In which week did the ring come out?'
                : 'In which week did the patch come off or the change fall due? (a late change counts in the week the new patch is for)'}
              items={WEEKS}
              value={weekChoice}
              onPick={setWeekChoice}
            />
            {staleStart && (
              <p className="text-[11px] text-muted-foreground" data-testid="ring-patch-stale-start">Your saved cycle start is more than 4 weeks before that day; pick the week yourself or update your dates.</p>
            )}
            {todayDay != null && (
              <p className="text-[11px] text-muted-foreground" data-testid="ring-patch-today">Today is day {todayDay} of your cycle.</p>
            )}
          </div>
        )}

        {g && (
          <>
            <div>
              <p className="text-xs font-semibold mb-1.5">What to do now</p>
              <ol className="list-decimal pl-5 space-y-1 text-sm">
                {g.steps.map(s => <li key={s}>{s}</li>)}
              </ol>
            </div>
            {g.extraProtection && (
              <p className="text-sm rounded-lg border border-border bg-muted/40 p-3">
                <span className="font-medium">Extra protection: </span>{g.extraProtection}
              </p>
            )}
            {g.emergency && (
              <div className={cn('rounded-lg border p-3 text-sm', g.emergency.consider ? 'border-destructive/40' : 'border-border')}>
                <p className="font-medium mb-1">{g.emergency.consider ? 'Emergency contraception may be needed' : 'About emergency contraception'}</p>
                <p className="text-muted-foreground text-[13px] leading-snug">{g.emergency.text}</p>
              </div>
            )}
            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span>{g.footer}</span>
            </p>
            <p className="text-[11px] text-muted-foreground" data-testid="ring-patch-source">{g.ruleSource}</p>
          </>
        )}

        <Button variant="outline" onClick={() => onOpenChange(false)}>Done</Button>
      </DialogContent>
    </Dialog>
  );
}
