import { DATE_FMT } from '@/lib/dateFormat';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { differenceInDays, format, parseISO } from 'date-fns';
import { Syringe, Check, Clock, Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import { PREGNANCY_VACCINES as VACCINES, PREG_VACCINES_KEY, gestationalDay, rsvFitsDueDate, windowPassed, type Vaccine, type VaccineState } from '@/lib/pregnancyVaccines';

// Pregnancy vaccination checklist — Tdap (Swiss plan ideally 13–26w,
// catch-up until 2 weeks before the due date, i.e. through week 37; ACOG 27–36w), flu (any trimester, seasonal), RSV / Abrysvo
// (32–36w, only for a due date October to March), COVID-19 (only as
// indicated since BAG Update 2026, so never "Due now"). Following the
// Swiss vaccination plan 2026 (BAG) and the ACOG 2026 Maternal
// Immunization Schedule. We can't dispense or schedule shots; what we can do is
// surface the window per shot, prompt at the right gestational
// week, and let the patient mark what's been received so it stops
// nudging.
//
// Renders for pregnancy mode only.

interface PregnancyVaccinationsProps {
  dueDate: Date | null;
}

const STORAGE_KEY = PREG_VACCINES_KEY;

export default function PregnancyVaccinations({ dueDate }: PregnancyVaccinationsProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [state, setState] = useState<VaccineState>({});

  const accountVersion = useAccountDataVersion([user ? STORAGE_KEY(user.id) : null]);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(user?.id, [user ? STORAGE_KEY(user.id) : null]);
  useEffect(() => {
    if (!user) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY(user.id));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setState(parsed);
      }
    } catch { /* ignore */ }
  }, [user, accountVersion]);

  const persist = (next: VaccineState) => {
    if (!user) return;
    try { window.localStorage.setItem(STORAGE_KEY(user.id), JSON.stringify(next)); } catch { /* ignore */ }
    pushAccountData(user.id, STORAGE_KEY(user.id));
    setState(next);
  };

  // Gestational week from due date.
  const gestWeek = useMemo(() => {
    if (!dueDate) return null;
    const start = new Date(dueDate);
    start.setDate(start.getDate() - 280);
    const days = differenceInDays(new Date(), start);
    if (days < 0 || days > 320) return null;
    return Math.floor(days / 7);
  }, [dueDate]);

  const markReceived = (key: string) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    persist({ ...state, [key]: { receivedDate: today } });
    toast({ title: 'Marked received', description: `${VACCINES.find(v => v.key === key)?.label} on ${format(new Date(), DATE_FMT)}.` });
  };
  const markDeclined = (key: string) => {
    persist({ ...state, [key]: { declined: true } });
  };
  const undo = (key: string) => {
    const next = { ...state };
    delete next[key];
    persist(next);
  };

  // Status per vaccine: received / declined / due-now / upcoming / past-due.
  type StatusKey = 'received' | 'declined' | 'due_now' | 'upcoming' | 'past_due' | 'not_yet' | 'not_advised' | 'ask';
  const getStatus = (v: Vaccine): { key: StatusKey; label: string; color: string } => {
    if (state[v.key]?.receivedDate) {
      return {
        key: 'received',
        label: `Received ${format(parseISO(state[v.key].receivedDate!), DATE_FMT)}`,
        color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200',
      };
    }
    if (state[v.key]?.declined) {
      return {
        key: 'declined',
        label: 'Marked not now',
        color: 'bg-muted text-muted-foreground',
      };
    }
    if (gestWeek === null) {
      return { key: 'not_yet', label: 'Due date needed', color: 'bg-muted text-muted-foreground' };
    }
    if (v.key === 'rsv' && !rsvFitsDueDate(dueDate)) {
      return {
        key: 'not_advised',
        label: 'Not advised for an April–September due date: antibody for baby in October',
        color: 'bg-muted text-muted-foreground',
      };
    }
    if (v.cadence === 'as-indicated') {
      return {
        key: 'ask',
        label: 'Ask your doctor whether it is advised for you',
        color: 'bg-muted text-muted-foreground',
      };
    }
    if (gestWeek < v.windowStartWeek) {
      const weeksAway = v.windowStartWeek - gestWeek;
      return {
        key: 'upcoming',
        label: `Due in ${weeksAway} week${weeksAway === 1 ? '' : 's'}`,
        color: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300',
      };
    }
    if (windowPassed(v, gestWeek, gestationalDay(dueDate))) {
      return {
        key: 'past_due',
        label: 'Window passed — ask your doctor or midwife',
        color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
      };
    }
    return {
      key: 'due_now',
      // Past the ideal weeks but still in the Swiss catch-up window (Tdap).
      label: v.idealEndWeek != null && gestWeek > v.idealEndWeek ? 'Due now: catch-up dose' : 'Due now',
      color: 'bg-primary/5 text-primary',
    };
  };

  if (!dueDate || gestWeek === null) return null;
  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your vaccinations just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }

  // Sort: due now first, then upcoming, then past-due, then received/declined.
  const ranked = [...VACCINES].sort((a, b) => {
    const order: Record<StatusKey, number> = {
      due_now: 0,
      upcoming: 1,
      past_due: 2,
      ask: 3,
      not_yet: 4,
      not_advised: 5,
      received: 6,
      declined: 7,
    };
    return order[getStatus(a).key] - order[getStatus(b).key];
  });

  return (
    <Card className="p-4 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center">
          <Syringe className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Pregnancy vaccinations</p>
          <p className="text-[11px] text-muted-foreground">
            Swiss vaccination plan (BAG) and ACOG · week {gestWeek}
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {ranked.map(v => {
          const status = getStatus(v);
          return (
            <li key={v.key} className="border rounded-lg p-3 bg-card">
              <div className="flex items-baseline justify-between gap-2 flex-wrap mb-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold">{v.label}</span>
                  <span className="text-[10px] text-muted-foreground">{v.fullName}</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${status.color}`}>
                  {status.label}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mb-2">
                <Clock className="h-3 w-3 inline mr-1 -mt-0.5" />
                {v.windowText ?? (v.windowStartWeek === 0 ? 'Any week of pregnancy' : `Weeks ${v.windowStartWeek}–${v.windowEndWeek}`)}
                {' · '}{v.cadence === 'every-pregnancy' ? 'every pregnancy' : v.cadence === 'once-per-season' ? 'once per season' : 'as indicated'}
              </p>
              <p className="text-[11px] text-muted-foreground mb-2">{v.rationale}</p>
              {status.key !== 'received' && status.key !== 'declined' && (
                <div className="flex gap-1.5">
                  <Button size="sm" className="tap-target h-7 text-[11px]" onClick={() => markReceived(v.key)}>
                    <Check className="h-3 w-3 mr-1" />
                    Mark received
                  </Button>
                  <Button size="sm" variant="ghost" className="tap-target h-7 text-[11px]" onClick={() => markDeclined(v.key)}>
                    Not now
                  </Button>
                </div>
              )}
              {(status.key === 'received' || status.key === 'declined') && (
                <Button size="sm" variant="ghost" className="h-7 text-[11px] text-muted-foreground" onClick={() => undo(v.key)}>
                  Undo
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed flex items-start gap-1.5">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
        <span>
          Reference: ACOG 2026 maternal immunization schedule and CDC guidance for pregnancy; Swiss timing from the{' '}
          <a href="https://www.bag.admin.ch/de/schweizerischer-impfplan" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">BAG Swiss vaccination schedule</a>{' '}
          (Swiss vaccination plan 2026; RSV: BAG-Bulletin 2026, 1, Update 2026 of 29 September 2026; COVID-19: BAG-Bulletin 2026, 2, Update 2026 of 28 September 2026). Status is saved
          to your account — share with your doctor or midwife at the next visit. Schedules update annually.
        </span>
      </p>
    </Card>
  );
}
