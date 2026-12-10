import { useEffect, useMemo, useState } from 'react';
import { differenceInYears, format, parseISO } from 'date-fns';
import { Shield, Plus, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { DATE_FMT } from '@/lib/dateFormat';
import { emitHealthDataChange } from '@/lib/data-events';
import { pushAccountData, useAccountDataLoadFailed, useAccountDataVersion } from '@/lib/account-data';
import { LoadFailed } from '@/components/LoadFailed';
import { SCREENINGS_KEY } from '@/lib/screenings';
import {
  AGE_TO, CERVICAL_STAGES, cervicalKey, cervicalState, parseTests,
  type CervicalTest, type TestResult, type TestType,
} from '@/lib/cervicalScreening';
import { RESULT_LABEL, TEST_LABEL, testForAge } from '@/lib/cervicalScreeningText';

// "Cervical screening" on the stage page before menopause: her smear / HPV
// tests with results, when the next is due (SGGG 2026: every 3 years from
// 21 to 70 with normal results; after a result that is not normal, the
// date her gynaecologist gave), and the HPV vaccine line. All rules in
// lib/cervicalScreening.ts. Records are account-synced device data.

function readJSON(key: string): unknown {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

function readAge(uid: string): number | null {
  const info = readJSON(`womanie_basic_info_${uid}`) as { dateOfBirth?: string | null } | null;
  if (!info?.dateOfBirth) return null;
  const d = parseISO(info.dateOfBirth);
  if (Number.isNaN(d.getTime())) return null;
  const y = differenceInYears(new Date(), d);
  return y > 0 && y < 130 ? y : null;
}

const today = () => format(new Date(), 'yyyy-MM-dd');

export default function CervicalScreeningCard({ mode }: { mode: string }) {
  const { user } = useAuth();
  const uid = user?.id ?? '';
  const version = useAccountDataVersion([uid ? cervicalKey(uid) : null, uid ? `womanie_basic_info_${uid}` : null]);
  // Offline with none of it on this device: say so, not the empty state.
  const accountLoad = useAccountDataLoadFailed(uid, [uid ? cervicalKey(uid) : null]);
  const [tests, setTests] = useState<CervicalTest[]>([]);
  const [age, setAge] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState('');
  const [test, setTest] = useState<TestType>('pap');
  const [result, setResult] = useState<TestResult>('normal');
  const [followUp, setFollowUp] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    setTests(parseTests(readJSON(cervicalKey(uid))));
    setAge(readAge(uid));
  }, [uid, version]);

  const state = useMemo(() => cervicalState(tests, age), [tests, age]);
  if (!uid || !CERVICAL_STAGES.includes(mode)) return null;
  if (accountLoad.failed) {
    return <LoadFailed className="p-4" message="We couldn't load your cervical screening tests just now. Check your connection and try again." onRetry={accountLoad.retry} />;
  }

  const persist = (next: CervicalTest[]) => {
    try { localStorage.setItem(cervicalKey(uid), JSON.stringify(next)); } catch { setError('This browser could not save it.'); return; }
    pushAccountData(uid, cervicalKey(uid));
    // Keep the menopause "Preventive screening" card in step (last smear date).
    const latest = next[next.length - 1];
    try {
      const recs = (readJSON(SCREENINGS_KEY(uid)) ?? {}) as Record<string, { lastDone: string | null }>;
      const prev = recs.pap?.lastDone ?? null;
      if (latest && (!prev || latest.date > prev)) {
        localStorage.setItem(SCREENINGS_KEY(uid), JSON.stringify({ ...recs, pap: { lastDone: latest.date } }));
        pushAccountData(uid, SCREENINGS_KEY(uid));
      }
    } catch { /* the card's own list is saved; the other card catches up next time */ }
    setTests(next);
    emitHealthDataChange();
  };

  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) { setError('Pick the date of the test (not in the future).'); return; }
    if (followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) { setError('Pick a valid follow-up date.'); return; }
    persist(parseTests([...tests, { date, test, result, followUp: followUp || null }]));
    setAdding(false); setDate(''); setTest('pap'); setResult('normal'); setFollowUp(''); setError(null);
  };

  const remove = (t: CervicalTest) => persist(tests.filter(x => x !== t));

  const statusLine = (() => {
    switch (state.kind) {
      case 'too-young': return { text: 'Routine cervical screening starts at 21 in Switzerland. Nothing to do yet.', badge: null };
      case 'past-70': return { text: `After ${AGE_TO}, with normal results so far, screening usually stops. Ask your gynaecologist what fits you.`, badge: null };
      case 'none': return { text: 'Add your last smear or HPV test and Womanie works out when the next one is due. Not sure when it was? Your gynaecologist\'s practice can tell you.', badge: null };
      case 'follow-up-unknown': return { text: 'Your last result was not normal. That is common and usually means closer checks, not cancer. Add the date of the next check your gynaecologist gave you, so Womanie can remind you.', badge: 'Add follow-up date' };
      case 'scheduled': {
        const when = format(state.due, DATE_FMT);
        const what = state.byDoctor ? 'Next check (date from your gynaecologist)' : 'Next screening';
        return {
          text: state.status === 'overdue' ? `${what} was due on ${when}: time to book.` : `${what}: ${when}.`,
          badge: state.status === 'overdue' ? 'Due' : state.status === 'due-soon' ? 'Due soon' : 'Up to date',
        };
      }
    }
  })();

  return (
    <Card className="p-4 space-y-3" data-testid="cervical-screening-card">
      <div className="flex items-center gap-2">
        <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 aria-level={2} className="text-sm font-semibold">Cervical screening</h3>
        {statusLine.badge && <Badge variant={statusLine.badge === 'Up to date' ? 'outline' : 'default'} className="ml-auto text-[10px]">{statusLine.badge}</Badge>}
      </div>
      <p className="text-sm">{statusLine.text}</p>
      {state.kind !== 'too-young' && <p className="text-xs text-muted-foreground">{testForAge(age)} With normal results, every 3 years from 21 to 70.</p>}

      {tests.length > 0 && (
        <ul className="space-y-1">
          {[...tests].reverse().map(t => (
            <li key={`${t.date}-${t.test}`} className="flex items-center gap-2 text-xs">
              <span className="tabular-nums">{format(parseISO(t.date), DATE_FMT)}</span>
              <span className="text-muted-foreground">{TEST_LABEL[t.test]}</span>
              <span className={t.result === 'abnormal' ? 'font-semibold text-primary' : ''}>{RESULT_LABEL[t.result]}</span>
              {t.followUp && <span className="text-muted-foreground">· next check {format(parseISO(t.followUp), DATE_FMT)}</span>}
              <button type="button" onClick={() => remove(t)} aria-label={`Remove the test of ${format(parseISO(t.date), DATE_FMT)}`}
                className="ml-auto text-muted-foreground/60 hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="rounded-lg border p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="cx-date" className="text-xs">Date of the test</Label>
              <Input id="cx-date" type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} className="h-8" />
            </div>
            <div>
              <Label htmlFor="cx-test" className="text-xs">Test</Label>
              <select id="cx-test" value={test} onChange={e => setTest(e.target.value as TestType)}
                className="block h-8 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="pap">Pap smear</option>
                <option value="hpv">HPV test</option>
                <option value="both">Both</option>
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor="cx-result" className="text-xs">Result</Label>
            <select id="cx-result" value={result} onChange={e => setResult(e.target.value as TestResult)}
              className="block h-8 w-full rounded-md border border-input bg-background px-2 text-sm">
              <option value="normal">Normal</option>
              <option value="abnormal">Not normal (for example cell changes or HPV found)</option>
              <option value="unknown">Not known yet</option>
            </select>
          </div>
          <div>
            <Label htmlFor="cx-follow" className="text-xs">Next check date from your gynaecologist (optional)</Label>
            <Input id="cx-follow" type="date" value={followUp} onChange={e => setFollowUp(e.target.value)} className="h-8 w-44" />
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => { setAdding(false); setError(null); }}>Cancel</Button>
            <Button size="sm" className="flex-1" onClick={save}>Save</Button>
          </div>
        </div>
      ) : (
        state.kind !== 'too-young' && (
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setAdding(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a test
          </Button>
        )
      )}

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        HPV vaccination is recommended in Switzerland from 11 to 14, with catch-up up to 26 (BAG). Vaccinated or not, keep going to screening.
        Bleeding after sex or between periods is worth getting checked whenever it happens, whatever the date of your last test.
      </p>
      <p className="text-[10px] text-muted-foreground">Schedule: Swiss Society of Gynaecology and Obstetrics (SGGG), expert letter 97, 2026.</p>
    </Card>
  );
}
