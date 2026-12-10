import { DATE_FMT } from '@/lib/dateFormat';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Shield, Plus, Check, AlertCircle, CalendarClock, Undo2 } from 'lucide-react';
import { format, addMonths, parseISO } from 'date-fns';
import { SCREENING_SCHEDULE, SCREENINGS_KEY, screeningStatus, type ScreeningRecord, type ScreeningScope } from '@/lib/screenings';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import { cervicalKey, parseTests } from '@/lib/cervicalScreening';

// Screening tracker for post-menopause / general adult preventive
// care. The Post-Menopause dashboard already listed the screenings as
// static cards in a "Screening Reminder" callout — useful info but no
// way to record what's been done or when the next one is due.
//
// Stored in per-user localStorage keyed by screening type. When the
// schema gets an `appointments` extension or a dedicated screenings
// table this swaps out cleanly.

interface ScreeningTrackerProps {
  // For post-menopause we use the full screening list; other modes
  // (menopause, pregnancy etc.) get a curated subset.
  scope: ScreeningScope;
}

// Long descriptions (sources, Swiss insurance rules); the schedule and the
// due rule are in lib/screenings.ts, shared with Home's Today list.
const DESCRIPTIONS: Record<string, string> = {
  'mammogram': 'Every 2 years from 40 to 74 (USPSTF 2024). In Switzerland, many cantons run programmes that invite women from 50 every 2 years; basic insurance pays for these programme mammograms with no deductible, the co-payment still applies (KLV Art. 12e). Can find breast cancer before it can be felt.',
  'dexa': 'Bone density scan (DXA). Recommended from 65, and earlier after menopause if a risk check shows a higher fracture risk, e.g. smoking, low body weight, a parent with a hip fracture (USPSTF 2025). How often to repeat it depends on your result and treatment; no guideline sets one interval for everyone, so the 2-year reminder here is an app reminder. In Switzerland, basic insurance pays for DXA only for set reasons (e.g. a fracture after a minor fall, long-term cortisone, low sex hormones), and repeat scans at most every 2 years while the risk lasts (KLV Annex 1).',
  'colonoscopy': 'Every 10 years from 45 if average risk (USPSTF 2021). In Switzerland, screening from 50 is covered by basic insurance (a colonoscopy every 10 years or a stool blood test every 2 years), and many cantons run programmes; ask your doctor about the age limits. More often if you have a family history of colorectal cancer.',
  'pap': 'In Switzerland every 3 years from 21 to 70 if results are normal: a cell test (Pap) from 21 to 29, a Pap or an HPV test from 30; both together is not recommended (SGGG 2026). Basic insurance pays for the smear (yearly for the first two, then every 3 years) but not for an HPV test used for screening (KLV Art. 12e). Ask your gynaecologist what fits you.',
  'cholesterol': 'Often checked about every 5 years in average-risk adults (guidelines differ, so this is an app reminder); more often if you have heart-disease risk factors.',
  'blood-pressure': 'At least once a year from 40 (USPSTF 2021); home monitoring if your last reading was elevated.',
  'thyroid': 'No routine test is recommended for adults without symptoms (USPSTF: not enough evidence), so the 5-year reminder is an app reminder. Ask for a test if you have symptoms such as tiredness or weight changes, or a family history of thyroid disease.',
  'diabetes': 'About every 3 years from 35 (American Diabetes Association; USPSTF 2021 for adults 35-70 with overweight). Earlier and more often with overweight, a family history, earlier gestational diabetes or PCOS.',
};

const KEY = SCREENINGS_KEY;

const ScreeningTracker = ({ scope }: ScreeningTrackerProps) => {
  const { user } = useAuth();
  const userId = user?.id;
  const { toast } = useToast();
  const [records, setRecords] = useState<Record<string, ScreeningRecord>>({});
  // The date chosen in each row's date box; saved only from the button.
  const [chosen, setChosen] = useState<Record<string, string>>({});
  // The date each row had before she marked it this time, so Undo puts it
  // back (a test logged by mistake over an older one keeps the older one).
  const [before, setBefore] = useState<Record<string, ScreeningRecord | undefined>>({});

  // Dates on the cervical screening card: that card may set the Pap row's
  // date (CervicalScreeningCard persist), and the row then says so.
  const [cervicalDates, setCervicalDates] = useState<string[]>([]);

  const accountVersion = useAccountDataVersion([userId ? KEY(userId) : null, userId ? cervicalKey(userId) : null]);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(userId, [userId ? KEY(userId) : null, userId ? cervicalKey(userId) : null]);
  useEffect(() => {
    if (!userId) return;
    try {
      setCervicalDates(parseTests(JSON.parse(localStorage.getItem(cervicalKey(userId)) ?? '[]')).map(t => t.date));
    } catch {
      setCervicalDates([]);
    }
    try {
      const raw = localStorage.getItem(KEY(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ScreeningRecord>;
        setRecords(parsed);
      }
    } catch {
      // Corrupt JSON — start empty.
    }
  }, [userId, accountVersion]);

  const persist = (next: Record<string, ScreeningRecord>) => {
    setRecords(next);
    if (!userId) return;
    try {
      localStorage.setItem(KEY(userId), JSON.stringify(next));
      pushAccountData(userId, KEY(userId));
    } catch {
      // Quota / private mode — accept in-memory state.
    }
  };

  const markDone = (id: string, date: string) => {
    if (!(id in before)) setBefore(b => ({ ...b, [id]: records[id] }));
    persist({ ...records, [id]: { lastDone: date } });
    const screening = SCREENING_SCHEDULE.find(s => s.id === id);
    if (screening) {
      const due = addMonths(parseISO(date), screening.cadenceMonths);
      toast({
        title: `${screening.label} logged`,
        description: `Next due ${format(due, 'MMM yyyy')}.`,
      });
    }
  };

  // Undo the date marked here (back to the one before), or remove a saved
  // date she no longer wants, as the cervical screening card does.
  const undoDone = (id: string) => {
    const next = { ...records };
    const prev = id in before ? before[id] : undefined;
    if (prev?.lastDone) next[id] = prev; else delete next[id];
    persist(next);
    setBefore(b => { const n = { ...b }; delete n[id]; return n; });
  };

  const relevant = SCREENING_SCHEDULE.filter(s => s.scopes.includes(scope))
    .map(s => ({ ...s, description: DESCRIPTIONS[s.id] ?? '' }));

  // Status for each: never done / overdue / due soon / up to date.
  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');
  const items = relevant.map(s => ({ s, ...screeningStatus(records[s.id], s.cadenceMonths, today) }));

  // Sort: overdue first, then due-soon, then never (so user sees what
  // matters first), then up-to-date last.
  const order: Record<string, number> = { overdue: 0, 'due-soon': 1, never: 2, 'up-to-date': 3 };
  items.sort((a, b) => order[a.status] - order[b.status]);

  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your screenings just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 aria-level={3} className="font-semibold flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" />
          Preventive screening
        </h4>
        <Badge variant="outline" className="text-[10px]">
          Tap a screening when you complete it
        </Badge>
      </div>

      <p className="text-xs text-muted-foreground -mt-1">
        Intervals follow US (USPSTF) general-population advice where a guideline sets one;
        otherwise they are app reminders. Swiss programmes and your doctor may suggest a
        different schedule based on your personal and family history.
      </p>

      <ul className="space-y-2">
        {items.map(({ s, status, lastDone, nextDue, daysUntilDue }) => {
          const statusBadge =
            status === 'overdue' ? (
              <Badge variant="destructive" className="text-[10px]">
                Overdue by {Math.abs(daysUntilDue)}d
              </Badge>
            ) : status === 'due-soon' ? (
              <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-700 dark:text-amber-300">
                Due in {daysUntilDue}d
              </Badge>
            ) : status === 'never' ? (
              <Badge variant="outline" className="text-[10px]">
                Not logged
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] border-emerald-400 text-emerald-700 dark:text-emerald-300">
                Up to date
              </Badge>
            );
          const StatusIcon =
            status === 'overdue' || status === 'due-soon' ? AlertCircle :
            status === 'up-to-date' ? Check :
            CalendarClock;
          const statusIconClass =
            status === 'overdue' ? 'text-destructive' :
            status === 'due-soon' ? 'text-amber-600' :
            status === 'up-to-date' ? 'text-emerald-600' :
            'text-muted-foreground';
          return (
            <li
              key={s.id}
              className={`border rounded-lg p-3 space-y-2 ${
                status === 'overdue' ? 'border-destructive/30 bg-destructive/5' :
                status === 'due-soon' ? 'border-amber-300/60 bg-amber-50/40 dark:bg-amber-900/10' :
                'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusIcon className={`h-4 w-4 ${statusIconClass}`} />
                    <span className="text-sm font-medium">{s.label}</span>
                    {statusBadge}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {s.description}
                  </p>
                  {lastDone && (
                    <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                      <span>
                        Last done {format(lastDone, DATE_FMT)}
                        {nextDue && ` · Next due ${format(nextDue, 'MMM yyyy')}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => undoDone(s.id)}
                        className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground"
                        aria-label={s.id in before ? `Undo, ${s.label}` : `Remove the date for ${s.label}`}
                      >
                        <Undo2 className="h-3 w-3" />
                        {s.id in before ? 'Undo' : 'Remove'}
                      </button>
                    </p>
                  )}
                  {s.id === 'pap' && records.pap?.lastDone && cervicalDates.includes(records.pap.lastDone) && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">Updated from your cervical screening card</p>
                  )}
                </div>
              </div>
              {/* Pick the date, then save it with the button (changing the
                  date alone saves nothing). Wraps on phones so the date
                  stays readable and the button stays inside the card. */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex flex-1 basis-[14rem] items-center gap-2 whitespace-nowrap text-[11px] text-muted-foreground">
                  Done on
                  <input
                    type="date"
                    aria-label={`Date done, ${s.label}`}
                    max={todayStr}
                    value={chosen[s.id] ?? todayStr}
                    onChange={(e) => setChosen(c => ({ ...c, [s.id]: e.target.value }))}
                    className="px-2 py-1 border rounded bg-background text-foreground text-xs flex-1 min-w-[7.5rem]"
                  />
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1 shrink-0"
                  disabled={!(chosen[s.id] ?? todayStr) || (chosen[s.id] ?? todayStr) > todayStr}
                  onClick={() => {
                    markDone(s.id, chosen[s.id] ?? todayStr);
                    setChosen(c => { const n = { ...c }; delete n[s.id]; return n; });
                  }}
                >
                  <Plus className="h-3 w-3" />
                  {(chosen[s.id] ?? todayStr) === todayStr ? 'Done today' : 'Save date'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

export default ScreeningTracker;
