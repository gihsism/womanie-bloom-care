import { DATE_FMT } from '@/lib/dateFormat';
import { LoadFailed } from '@/components/LoadFailed';
import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/integrations/db/client';
import {
  Baby,
  Heart,
  CheckCircle2,
  Activity,
  Moon,
  Apple,
  Droplet,
} from 'lucide-react';
import { differenceInDays, differenceInWeeks, format, parseISO } from 'date-fns';
import BabyTracker from './BabyTracker';
import PostpartumLochiaCard from './PostpartumLochiaCard';
import PostpartumPelvicFloor from './PostpartumPelvicFloor';
import PostpartumRecoveryCheckin from './PostpartumRecoveryCheckin';
import PostpartumNutrition from './PostpartumNutrition';
import { moodCheckEveryDays, moodCheckWindowOver } from '@/lib/postnatalCheck';
import { youngestBirthDate } from '@/lib/babies';
import { pushAccountData, useAccountDataVersion } from '@/lib/account-data';
import { EPDS_HISTORY_KEY, latestEpdsDate, laterDay, onEpdsSaved } from '@/lib/epdsHistory';
import { Line143, Tel144 } from '@/components/HelpNumbers';

// Postpartum-mode dashboard.
//
// Built to cover the first 12 months after birth — the period
// where the body, mood, and routine are still recalibrating. The
// app already handles many of the relevant signals (sleep, mood,
// symptoms) generically, so this dashboard is mostly:
//   1. Anchoring around days/weeks since birth.
//   2. Surfacing time-bound clinical milestones (6-week visit,
//      lochia resolution window, mood-screening cues).
//   3. A recovery checklist the patient can tick off.
//
// Birth date lives in localStorage (same approach as DOB until the
// profiles schema picks up a column for it).

const lsKey = (userId: string) => `womanie_postpartum_birth_${userId}`;

const recoveryMilestonesKey = (userId: string) => `postpartum:${userId}:milestones`;

const ppdSelfCheckKey = (userId: string) => `postpartum:${userId}:ppd-checkin`;

interface RecoveryItem {
  id: string;
  label: string;
  weeksFrom: number;
  weeksTo: number;
  category: 'visit' | 'physical' | 'emotional' | 'baby';
  why: string;
}

// Swiss schedule (round 25): baby check-ups per Pädiatrie Schweiz (first week,
// then 1, 2, 4, 6, 9, 12 months; Checkliste Vorsorgeuntersuchungen); midwife home
// visits, 3 breastfeeding sessions and one postnatal check in weeks 6-10 per BAG
// "Krankenversicherung: Leistungen bei Mutterschaft". Ids unchanged (saved ticks).
const RECOVERY: RecoveryItem[] = [
  { id: 'pediatrician-2-3-days', label: 'First baby check-up (first week)', weeksFrom: 0, weeksTo: 1, category: 'baby', why: 'Usually done in the hospital or birth centre before you go home (Pädiatrie Schweiz): weight, jaundice and a full check.' },
  { id: 'lactation-week-1', label: 'Breastfeeding / feeding help if you want it', weeksFrom: 0, weeksTo: 2, category: 'baby', why: 'Basic insurance pays for three breastfeeding counselling sessions (BAG); your midwife helps too. Early help is easiest if feeding is hard.' },
  { id: 'lochia-resolves', label: 'Lochia (postpartum bleeding) gradually lightens', weeksFrom: 1, weeksTo: 6, category: 'physical', why: 'Soaking a pad in an hour or less, or clots bigger than an egg, is an urgent warning sign (CDC): get medical help now.' },
  { id: 'pediatrician-1-2-weeks', label: "Midwife home visits: baby's weight", weeksFrom: 1, weeksTo: 3, category: 'baby', why: 'Basic insurance pays for midwife home visits up to 56 days after the birth: up to 16 after a first birth, a caesarean, a premature or multiple birth, otherwise 10 (BAG). Babies lose some weight at first; most are back to their birth weight by about 3 weeks (NHS).' },
  { id: 'mood-check-2-weeks', label: 'Baby-blues / mood self-check (~2 weeks)', weeksFrom: 1, weeksTo: 3, category: 'emotional', why: 'Brief sad/tearful days are common. If they persist past 2 weeks → screen for PPD.' },
  { id: 'six-week-visit', label: 'Postnatal check-up for you (weeks 6–10)', weeksFrom: 5, weeksTo: 10, category: 'visit', why: "Basic insurance pays for one check between weeks 6 and 10 (BAG): pelvic floor, mood, contraception, healing of any tear or incision. Baby's own check-ups are at 1, 2, 4, 6, 9 and 12 months (Pädiatrie Schweiz)." },
  { id: 'iron-recheck', label: 'Iron recheck if you bled heavily', weeksFrom: 5, weeksTo: 12, category: 'physical', why: 'Low ferritin from delivery blood loss can linger — fatigue you might be blaming on the baby.' },
  { id: 'pelvic-floor', label: 'Pelvic floor exercises / PT referral', weeksFrom: 4, weeksTo: 16, category: 'physical', why: 'Gentle pelvic floor exercises once you feel up to it (after a caesarean, ask first); PT if leaking, heaviness, or pain stays.' },
  { id: 'six-month-visit', label: 'Check in on yourself (~6 months)', weeksFrom: 22, weeksTo: 28, category: 'visit', why: 'An app reminder, not a set Swiss visit: sleep, mood and tiredness. Postpartum thyroiditis can cause an overactive phase 1–4 months and an underactive phase 4–8 months after birth (American Thyroid Association); ask your doctor if you feel unusually tired, low or jittery.' },
];

const PPD_FLAGS = [
  'Mood low or hopeless most of the time for more than two weeks',
  'Crying often without a clear reason',
  'Scary or unwanted thoughts about the baby (if they are about harming your baby, see below)',
  'Sleep problems beyond the obvious (can\'t sleep even when baby sleeps)',
  'Loss of interest in things you usually enjoy',
];

// Not "for more than two weeks" signs: shown on their own, with tappable
// numbers (components/HelpNumbers).
// - Harm: EPDS "Always look at item 10"; NHS lists thoughts of harming
//   yourself or your baby as a reason for urgent help. Same numbers as the
//   EPDS card.
// - Mental state (possible postpartum psychosis) and persistent
//   estrangement from the baby: same-day help. NICE CG192 1.5.12
//   (assessment within 4 hours); NHS: "a medical emergency ... request an
//   urgent assessment on the same day"; MBRRACE-UK red flags. The same text
//   is a red flag in the weekly recovery check-in (lib/postpartumRecovery).
const SelfHarmHelp = () => (
  <>
    Thoughts of harming yourself or your baby, even once, are a reason to get help today, not to wait. You will not be judged for saying this, and help works.
    {' '}Talk to your doctor or midwife, or call Die Dargebotene Hand on <Line143 />.
    {' '}If you might act on these thoughts or feel unsafe now, call <Tel144 />.
  </>
);
const MentalStateHelp = () => (
  <>
    A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. If you or your baby may be in danger, call <Tel144 />.
  </>
);
const EstrangedHelp = () => <>Feeling cut off or estranged from your baby, and the feeling does not go away: call your midwife or doctor today.</>;

const WELLNESS_TIPS = [
  { icon: Apple, label: 'Eat regularly — your body needs more calories during recovery, especially while breastfeeding.', color: 'text-primary' },
  { icon: Moon, label: 'Nap when you can, even 20-minute stretches. Too little sleep makes recovery and mood harder.', color: 'text-indigo-500' },
  { icon: Heart, label: 'Accept help — meals, errands, baby-holding. The "village" is a real thing and not optional.', color: 'text-pink-500' },
  { icon: Droplet, label: 'Drink to thirst. While breastfeeding, at least 2 L a day (Swiss BLV).', color: 'text-blue-500' },
];

const COULD_NOT_SAVE = 'Could not save. Check your connection and try again.';

/** Write the birth date to her latest Labour & birth record, or start one. False when it was not saved. */
async function saveBirthAt(userId: string, birthAt: string): Promise<boolean> {
  const { data, error } = await db.from('birth_records').select('id')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(1);
  if (error) return false;
  const id = (data?.[0] as { id?: string } | undefined)?.id;
  const { error: we } = id
    ? await db.from('birth_records').update({ birth_at: birthAt, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId)
    : await db.from('birth_records').insert({ user_id: userId, birth_at: birthAt }).select('id');
  return !we;
}

interface PostpartumDashboardProps {
  onNavigateToDoctorChat?: () => void;
}

const PostpartumDashboard = ({ onNavigateToDoctorChat }: PostpartumDashboardProps = {}) => {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const [birthDateStr, setBirthDateStr] = useState<string>('');
  const [showBirthForm, setShowBirthForm] = useState(false);
  const [pendingDate, setPendingDate] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  // The one-time copy of a device-only birth date to the account failed.
  const [copyFailed, setCopyFailed] = useState(false);
  // No birth date on this device and the account could not be read
  // (offline...): say so instead of asking for the date again.
  const [birthLoadFailed, setBirthLoadFailed] = useState(false);
  const [birthReload, setBirthReload] = useState(0);

  const [done, setDone] = useState<Record<string, boolean>>({});
  const [ppdLastCheck, setPpdLastCheck] = useState<string | null>(null);
  // Newest EPDS screener she filled in: it counts as a mood check-in too.
  const [epdsLast, setEpdsLast] = useState<string | null>(null);

  const accountVersion = useAccountDataVersion(userId ? [recoveryMilestonesKey(userId), ppdSelfCheckKey(userId), EPDS_HISTORY_KEY(userId)] : []);

  // Read on load, after an account sync, and when she submits the screener
  // further down this page.
  useEffect(() => {
    if (!userId) return;
    const read = () => {
      try { setEpdsLast(latestEpdsDate(localStorage.getItem(EPDS_HISTORY_KEY(userId)))); } catch { /* ignore */ }
    };
    read();
    return onEpdsSaved(read);
  }, [userId, accountVersion]);
  useEffect(() => {
    if (!userId) return;
    let localBirth: string | null = null;
    try {
      localBirth = localStorage.getItem(lsKey(userId));
      if (localBirth) setBirthDateStr(localBirth);
    } catch { /* ignore */ }
    // The account's Labour & birth record is the source of truth, so the
    // date entered there (or on another device) shows up here too.
    void (async () => {
      const { data, error: loadErr } = await db.from('birth_records').select('id, birth_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(1);
      // Could not read the account: keep the device date, write nothing
      // (a copy now could add a second birth record).
      setBirthLoadFailed(!!loadErr && !localBirth);
      if (loadErr) return;
      const rec = data?.[0] as { id?: string; birth_at?: string | null } | undefined;
      if (rec?.birth_at) {
        const d = format(new Date(rec.birth_at), 'yyyy-MM-dd');
        setBirthDateStr(d);
        try { localStorage.setItem(lsKey(userId), d); } catch { /* ignore */ }
      } else if (localBirth) {
        // Older device-only date: copy it into the account once.
        // If that fails, the date still shows from this device and the
        // copy is tried again next time; she is told it is not saved yet.
        const birthAt = new Date(`${localBirth}T12:00:00`).toISOString();
        const { error: ce } = rec?.id
          ? await db.from('birth_records').update({ birth_at: birthAt }).eq('id', rec.id).eq('user_id', userId)
          : await db.from('birth_records').insert({ user_id: userId, birth_at: birthAt }).select('id');
        if (ce) setCopyFailed(true);
      } else {
        // No birth record yet, but the baby tracker knows the birthday
        // (the Home figure already counts "day N of life" from it) —
        // use it instead of asking again. Display only; nothing written.
        // The youngest baby, as Home's postnatal-check row does: with an
        // older child saved first, the first baby saved said "100 weeks".
        const { data: babies } = await db.from('babies').select('birth_date').eq('user_id', userId);
        const bd = youngestBirthDate(((babies ?? []) as Array<{ birth_date?: string | null }>).map(b => b.birth_date));
        if (bd) setBirthDateStr(bd);
      }
    })();
    try {
      const raw = localStorage.getItem(recoveryMilestonesKey(userId));
      if (raw) setDone(JSON.parse(raw));
    } catch { /* ignore */ }
    try {
      const raw = localStorage.getItem(ppdSelfCheckKey(userId));
      if (raw) setPpdLastCheck(raw);
    } catch { /* ignore */ }
  }, [userId, birthReload]);

  // Re-read the ticks once the account sync has refreshed them (kept out
  // of the effect above so the birth-record logic doesn't run twice).
  useEffect(() => {
    if (!userId || !accountVersion) return;
    try {
      const raw = localStorage.getItem(recoveryMilestonesKey(userId));
      if (raw) setDone(JSON.parse(raw));
      const ppd = localStorage.getItem(ppdSelfCheckKey(userId));
      if (ppd) setPpdLastCheck(ppd);
    } catch { /* ignore */ }
  }, [userId, accountVersion]);

  const birthDate = useMemo(() => {
    if (!birthDateStr) return null;
    const d = parseISO(birthDateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [birthDateStr]);

  const stats = useMemo(() => {
    if (!birthDate) return null;
    const days = differenceInDays(new Date(), birthDate);
    const weeks = differenceInWeeks(new Date(), birthDate);
    return { days, weeks };
  }, [birthDate]);

  const persistDone = (next: Record<string, boolean>) => {
    setDone(next);
    try { localStorage.setItem(recoveryMilestonesKey(userId), JSON.stringify(next)); } catch { /* ignore */ }
    pushAccountData(userId, recoveryMilestonesKey(userId));
  };

  // The db client never throws: a failed save comes back as `error`, so
  // each step is checked and a failure says "Could not save", as the
  // Labour & birth page does, keeping the form open with her date.
  const [savingBirth, setSavingBirth] = useState(false);
  const setBirth = async () => {
    if (!pendingDate || savingBirth) return;
    const d = parseISO(pendingDate);
    if (Number.isNaN(d.getTime())) return;
    // Reject future dates and dates more than 2 years past — those
    // are almost certainly typos. Say why: Save used to do nothing.
    const days = differenceInDays(new Date(), d);
    if (days < 0) { setDateError('The birth date cannot be in the future.'); return; }
    if (days > 730) { setDateError('Enter a birth date within the last 2 years.'); return; }
    setDateError(null);
    setSavingBirth(true);
    // Save to the account's Labour & birth record (create it if missing).
    const birthAt = new Date(`${pendingDate}T12:00:00`).toISOString();
    const saved = await saveBirthAt(userId, birthAt);
    setSavingBirth(false);
    if (!saved) { setDateError(COULD_NOT_SAVE); return; }
    try { localStorage.setItem(lsKey(userId), pendingDate); } catch { /* ignore */ }
    setBirthDateStr(pendingDate);
    setShowBirthForm(false);
    setCopyFailed(false);
  };

  const ackPpd = () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    setPpdLastCheck(today);
    try { localStorage.setItem(ppdSelfCheckKey(userId), today); } catch { /* ignore */ }
    pushAccountData(userId, ppdSelfCheckKey(userId));
  };

  if (!birthDate && birthLoadFailed) {
    return <LoadFailed className="p-4" message="We couldn't load your birth details just now. Check your connection and try again." onRetry={() => setBirthReload(n => n + 1)} />;
  }

  // ── Empty state: we don't know when birth happened ──
  if (!birthDate) {
    return (
      <Card className="p-4 space-y-3 border-l-4 border-l-primary">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <Baby className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold">When was your baby born?</h3>
            <p className="text-xs text-muted-foreground">
              Add the birth date and your recovery steps, check-ins and the postnatal check show up at the right weeks.
            </p>
          </div>
        </div>
        {showBirthForm ? (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[9rem]">
              <Input aria-label="Baby's birth date"
                type="date"
                value={pendingDate}
                onChange={e => { setPendingDate(e.target.value); setDateError(null); }}
                max={format(new Date(), 'yyyy-MM-dd')}
                aria-invalid={dateError ? true : undefined}
                aria-describedby={dateError ? 'birth-date-error' : undefined}
              />
            </div>
            <Button onClick={() => { void setBirth(); }} size="sm" disabled={!pendingDate || savingBirth}>{savingBirth ? 'Saving…' : 'Save'}</Button>
            <Button variant="ghost" size="sm" onClick={() => { setShowBirthForm(false); setDateError(null); }}>Cancel</Button>
          </div>
        ) : (
          <Button onClick={() => setShowBirthForm(true)} size="sm" variant="outline">
            Set birth date
          </Button>
        )}
        {showBirthForm && dateError && <BirthDateError text={dateError} />}
      </Card>
    );
  }

  // ── Active state ──
  const weeksPp = stats!.weeks;
  const daysPp = stats!.days;

  // Bucket recovery items by relevance to "now."
  const dueNow: RecoveryItem[] = [];
  const upcoming: RecoveryItem[] = [];
  const past: RecoveryItem[] = [];
  for (const r of RECOVERY) {
    if (done[r.id]) {
      past.push(r);
      continue;
    }
    if (weeksPp >= r.weeksFrom && weeksPp <= r.weeksTo) dueNow.push(r);
    else if (weeksPp < r.weeksFrom) upcoming.push(r);
    else past.push(r);
  }

  // Only the ones she ticked count as done: the ones whose weeks went by
  // unticked are listed under "Already past / done" but were never done
  // (30 weeks after the birth, nothing ticked, the badge said "9/9 done").
  const doneCount = RECOVERY.filter(r => done[r.id]).length;

  // Lochia window: clinically 4–6 weeks. We surface a callout while
  // the patient is still in the window, plus the "if it gets heavier,
  // call your provider" reminder always.
  const inLochiaWindow = weeksPp <= 6;

  // PPD check-in suggested every 2 weeks for the first 3 months,
  // then monthly to 6 months. Roll forward when the user acknowledges.
  // The later of "I'm doing OK" and the newest EPDS screener counts.
  const lastMoodCheck = laterDay(ppdLastCheck, epdsLast);
  const ppdSuggested = (() => {
    if (moodCheckWindowOver(weeksPp)) return false;
    if (!lastMoodCheck) return true;
    const last = parseISO(lastMoodCheck);
    const sinceCheck = differenceInDays(new Date(), last);
    return sinceCheck >= moodCheckEveryDays(weeksPp);
  })();

  return (
    <div className="space-y-4">
      {/* Hero */}
      <Card className="p-4 bg-gradient-to-br from-pink-50 via-primary/5 to-muted/40 dark:from-pink-900/10 dark:via-primary/10 dark:to-muted/20">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Baby className="h-6 w-6 text-primary" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold">
              {daysPp <= 7
                ? `${daysPp} ${daysPp === 1 ? 'day' : 'days'} postpartum`
                : `${weeksPp} ${weeksPp === 1 ? 'week' : 'weeks'} postpartum`}
            </h2>
            <p className="text-xs text-muted-foreground">
              Baby born {format(birthDate, DATE_FMT)} ·{' '}
              {weeksPp <= 6 ? 'fourth-trimester window' : weeksPp <= 26 ? 'early postpartum recovery' : weeksPp <= 52 ? 'first-year transition' : 'one-year-plus postpartum'}
            </p>
          </div>
          <Button variant="ghost" size="sm" aria-label="Edit birth date" onClick={() => { setPendingDate(birthDateStr); setDateError(null); setShowBirthForm(true); }}>
            Edit
          </Button>
        </div>

        {showBirthForm && (
          <div className="flex flex-wrap items-end gap-2 mt-3">
            <div className="flex-1 min-w-[9rem]">
              <Input aria-label="Baby's birth date" type="date" value={pendingDate} onChange={e => { setPendingDate(e.target.value); setDateError(null); }} max={format(new Date(), 'yyyy-MM-dd')}
                aria-invalid={dateError ? true : undefined} aria-describedby={dateError ? 'birth-date-error' : undefined} />
            </div>
            <Button onClick={() => { void setBirth(); }} size="sm" disabled={savingBirth}>{savingBirth ? 'Saving…' : 'Save'}</Button>
            <Button variant="ghost" size="sm" onClick={() => { setShowBirthForm(false); setDateError(null); }}>Cancel</Button>
          </div>
        )}
        {showBirthForm && dateError && <BirthDateError text={dateError} />}
        {copyFailed && !showBirthForm && (
          <p role="status" className="text-xs text-muted-foreground mt-2">
            Your baby's birth date is only on this device for now. We could not save it to your account yet and will try again next time.
          </p>
        )}
      </Card>

      {/* Lochia visualization — reads back the lochia field
          DailyLogging encodes into daily_health_signals.notes.
          Hides itself when no entries exist or past week 8. */}
      {inLochiaWindow && <PostpartumLochiaCard birthDate={birthDate} />}

      {/* Weekly recovery check-in, first 12 weeks (self-hides after).
          Red flags per NHS -> "call your doctor or 144 now". */}
      <PostpartumRecoveryCheckin birthDate={birthDate} />

      {/* Lochia callout (only in the relevant window) */}
      {inLochiaWindow && (
        <Card className="p-3 border-l-4 border-l-red-400 bg-red-50/40 dark:bg-red-900/10">
          <div className="flex items-start gap-2">
            <Droplet className="h-4 w-4 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
            <div className="text-xs">
              <p className="font-medium mb-1">Postpartum bleeding (lochia)</p>
              <p className="text-muted-foreground leading-relaxed">
                Bleeding usually tapers from bright red → pink → brown → yellow over several weeks, often 4 to 6.
                Heavy bleeding (soaking a pad in an hour) or passing clots bigger than an
                egg is <span className="font-medium text-red-700 dark:text-red-300">not normal</span> — get medical help now (144 if very heavy or you feel faint).
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Mood self-check */}
      {ppdSuggested && (
        <Card className="p-3 border-l-4 border-l-primary/60 bg-primary/5">
          <div className="flex items-start gap-2 mb-2">
            <Heart className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
            <div className="text-xs flex-1">
              <p className="font-medium mb-1">Quick mood check-in</p>
              <p className="text-muted-foreground leading-relaxed mb-2">
                Depression in pregnancy or after birth affects about 1 in 7 mothers (ACOG) and
                can develop any time in the first year. Quick self-check — any of these for more than two weeks?
              </p>
              <ul aria-label="Signs to watch for more than two weeks" className="space-y-1 list-disc list-inside text-foreground/80">
                {PPD_FLAGS.map((f, i) => (
                  <li key={i} className="leading-snug">{f}</li>
                ))}
              </ul>
              <p className="mt-2 font-medium text-red-800 dark:text-red-200"><MentalStateHelp /></p>
              <p className="mt-2 font-medium text-red-800 dark:text-red-200"><EstrangedHelp /></p>
              <p className="mt-2 font-medium text-red-800 dark:text-red-200"><SelfHarmHelp /></p>
              <p className="text-muted-foreground mt-2">
                If any of those resonate, talk to your provider — PPD is highly treatable, and
                you don't have to push through it.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 ml-6">
            <Button size="sm" variant="outline" onClick={ackPpd}>
              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
              I'm doing OK
            </Button>
            {onNavigateToDoctorChat && (
              <Button size="sm" onClick={onNavigateToDoctorChat}>
                Ask the assistant
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Recovery checklist */}
      <Card className="p-4" data-testid="recovery-milestones">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Recovery milestones
          </h3>
          <Badge variant="outline" className="text-[10px]">
            {doneCount}/{RECOVERY.length} done
          </Badge>
        </div>
        <Progress value={(doneCount / RECOVERY.length) * 100} className="h-1.5 mb-3" aria-label="Recovery milestones done" />

        {dueNow.length > 0 && (
          <div className="mb-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1.5">Due around now</p>
            <ul className="space-y-1.5">
              {dueNow.map(r => (
                <RecoveryRow key={r.id} item={r} done={!!done[r.id]} onToggle={() => persistDone({ ...done, [r.id]: !done[r.id] })} />
              ))}
            </ul>
          </div>
        )}

        {upcoming.length > 0 && (
          <div className="mb-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1.5">Coming up</p>
            <ul className="space-y-1.5">
              {upcoming.slice(0, 3).map(r => (
                <RecoveryRow key={r.id} item={r} done={false} muted onToggle={() => persistDone({ ...done, [r.id]: true })} />
              ))}
            </ul>
          </div>
        )}

        {past.length > 0 && (
          <details>
            <summary className="text-[11px] uppercase tracking-wide text-muted-foreground cursor-pointer">
              Already past / done ({past.length})
            </summary>
            <ul className="space-y-1.5 mt-2">
              {past.map(r => (
                <RecoveryRow key={r.id} item={r} done={!!done[r.id]} muted onToggle={() => persistDone({ ...done, [r.id]: !done[r.id] })} />
              ))}
            </ul>
          </details>
        )}
      </Card>

      {/* Feeding tracker — shows for the first 6 months postpartum
          when feed timing is the most active question. After that
          the cadence stabilises and the tool isn't really needed. */}
      {weeksPp <= 26 && <BabyTracker />}

      {/* Pelvic floor habit — surfaces from week 2 (vaginal) /
          week 6 (C-section), most useful through ~6 months. */}
      {weeksPp >= 2 && weeksPp <= 26 && <PostpartumPelvicFloor />}

      {/* Nutrition reference — bucket-adapted to early / sustained /
          later postpartum windows. */}
      <PostpartumNutrition weeksPostpartum={weeksPp} />

      {/* Wellness tips */}
      <Card className="p-4">
        <h3 className="font-semibold flex items-center gap-2 mb-3">
          <Apple className="h-4 w-4 text-primary" />
          Take care of yourself
        </h3>
        <ul className="space-y-2">
          {WELLNESS_TIPS.map((t, i) => (
            <li key={i} className="flex items-start gap-2 text-xs">
              <t.icon className={`h-3.5 w-3.5 mt-0.5 flex-shrink-0 ${t.color}`} />
              <span className="text-muted-foreground leading-relaxed">{t.label}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

const BirthDateError = ({ text }: { text: string }) => (
  <p id="birth-date-error" role="alert" className="text-xs text-destructive mt-2">{text}</p>
);

const CATEGORY_TONE: Record<RecoveryItem['category'], string> = {
  visit: 'text-primary',
  physical: 'text-foreground/70',
  emotional: 'text-pink-600',
  baby: 'text-muted-foreground',
};

interface RecoveryRowProps {
  item: RecoveryItem;
  done: boolean;
  muted?: boolean;
  onToggle: () => void;
}

const RecoveryRow = ({ item, done, muted, onToggle }: RecoveryRowProps) => (
  <li className={`flex items-start gap-2 ${muted ? 'opacity-90' : ''}`}>
    <button
      type="button"
      className={`relative before:absolute before:-inset-3 before:content-[''] flex-shrink-0 mt-0.5 h-4 w-4 rounded border ${done ? 'bg-primary border-primary' : 'border-border'} flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
      onClick={onToggle}
      aria-label={done ? `Mark "${item.label}" not done` : `Mark "${item.label}" done`}
    >
      {done && <CheckCircle2 className="h-3 w-3 text-primary-foreground" />}
    </button>
    <div className="flex-1 text-xs">
      <p className={`leading-snug ${done ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
        <span className={`${CATEGORY_TONE[item.category]} mr-1`}>·</span>
        {item.label}
      </p>
      <p className="text-[11px] text-muted-foreground leading-snug">{item.why}</p>
    </div>
  </li>
);

export default PostpartumDashboard;
