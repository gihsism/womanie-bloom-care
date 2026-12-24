import { formatDate } from '@/lib/dateFormat';
import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { differenceInDays, differenceInMonths, format, parseISO } from 'date-fns';
import { CalendarRange, Activity, Thermometer, Zap, Droplet } from 'lucide-react';
import { summarisePeriodPain } from '@/lib/periodPain';
import { summariseBleeding } from '@/lib/heavyPeriods';
import { summariseUnexpected } from '@/lib/unexpectedBleeding';
import { cycleLengthPhrase } from '@/lib/patientTrends';

// Condensed tracking-summary card for the doctor's PatientDetails
// Overview tab. Same aggregation the patient sees on her own
// dashboard / print view, surfaced here so the doctor doesn't have
// to scroll the raw daily-signal list to get a sense of what's
// going on. Self-hides each sub-block when the underlying data
// isn't there.
//
// Inputs are already loaded by PatientDetails — no extra fetch.

interface PeriodRecord {
  period_start_date: string;
  cycle_length: number;
}

interface SignalRow {
  signal_date: string;
  symptoms: string[] | null;
  notes: string | null;
}

interface Props {
  periodRecords: PeriodRecord[];
  signals: SignalRow[];
  lifeStage: string | null;
}

const SYMPTOM_LABEL: Record<string, string> = {
  cramps: 'Cramps',
  headache: 'Headache',
  bloating: 'Bloating',
  tender_breasts: 'Tender breasts',
  back_pain: 'Back pain',
  nausea: 'Nausea',
  fatigue: 'Fatigue',
  acne: 'Acne',
  hot_flashes: 'Hot flashes',
  night_sweats: 'Night sweats',
  insomnia: 'Insomnia',
};

const MIN_VALID_CYCLE = 18;
const MAX_VALID_CYCLE = 90;

export default function DoctorPatientTrackingSummary({
  periodRecords,
  signals,
  lifeStage,
}: Props) {
  const cycleStats = useMemo(() => {
    if (periodRecords.length === 0) return null;
    const sorted = [...periodRecords].sort(
      (a, b) => Date.parse(b.period_start_date) - Date.parse(a.period_start_date)
    );
    const lastStart = parseISO(sorted[0].period_start_date);
    const daysSince = differenceInDays(new Date(), lastStart);
    const monthsSince = differenceInMonths(new Date(), lastStart);

    // Cycle gaps from consecutive starts. More robust than the
    // stored cycle_length which can be stale.
    const recent = sorted.slice(0, 7);
    const gaps: number[] = [];
    for (let i = 0; i < recent.length - 1; i++) {
      const g = differenceInDays(parseISO(recent[i].period_start_date), parseISO(recent[i + 1].period_start_date));
      if (g >= MIN_VALID_CYCLE && g <= MAX_VALID_CYCLE) gaps.push(g);
    }
    if (gaps.length === 0) {
      return { lastStart, daysSince, monthsSince, phrase: null, gaps: 0 };
    }
    return { lastStart, daysSince, monthsSince, phrase: cycleLengthPhrase(gaps), gaps: gaps.length };
  }, [periodRecords]);

  const topSymptoms = useMemo(() => {
    const counts: Record<string, number> = {};
    let daysLogged = 0;
    for (const s of signals) {
      const hasSym = s.symptoms && s.symptoms.length > 0;
      if (hasSym) {
        daysLogged++;
        for (const sym of s.symptoms!) counts[sym] = (counts[sym] ?? 0) + 1;
      }
    }
    const ranked = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, n]) => ({ key: k, label: SYMPTOM_LABEL[k] ?? k.replace(/_/g, ' '), count: n }));
    return { daysLogged, ranked };
  }, [signals]);

  const hotFlash = useMemo(() => {
    let total = 0;
    let daysWith = 0;
    for (const s of signals) {
      const m = (s.notes ?? '').match(/Hot flashes:\s*(\d+)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > 0) {
          total += n;
          daysWith++;
        }
      }
    }
    return { total, daysWith };
  }, [signals]);

  // The patient's period pain diary (0-10 per day, lib/periodPain.ts).
  const pain = useMemo(
    () => summarisePeriodPain(signals, periodRecords.map(r => r.period_start_date)),
    [signals, periodRecords],
  );
  const lastPain = pain.periods[0] ?? null;
  const heavy = useMemo(
    () => summariseBleeding(signals, periodRecords.map(r => r.period_start_date)),
    [signals, periodRecords],
  );
  const heavySigns = [...new Set(heavy.periods.slice(0, 3).flatMap(p => p.signs))];
  // Today on this device (signal dates are local days): the UTC date left
  // out a bleed logged today from 00:00 to 01:00/02:00 Swiss time.
  const unexpected = useMemo(
    () => summariseUnexpected(signals, periodRecords.map(r => r.period_start_date), format(new Date(), 'yyyy-MM-dd')),
    [signals, periodRecords],
  );
  const unexpectedShown = unexpected.afterSexDays.length > 0 || unexpected.betweenEpisodes.length > 0;

  const hasAnything =
    cycleStats !== null ||
    pain.hasData ||
    heavy.heavyPeriods > 0 ||
    unexpectedShown ||
    topSymptoms.daysLogged > 0 ||
    (lifeStage && (lifeStage === 'menopause' || lifeStage === 'post-menopause') && hotFlash.daysWith > 0);

  if (!hasAnything) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">Patient tracking summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {cycleStats && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <CalendarRange className="h-3.5 w-3.5" />
              Last period
            </span>
            <span className="font-medium">
              {formatDate(cycleStats.lastStart)}{' '}
              <span className="text-muted-foreground">
                ({cycleStats.daysSince === 0
                  ? 'today'
                  : cycleStats.daysSince === 1
                    ? '1 day ago'
                    : cycleStats.monthsSince >= 2
                      ? `${cycleStats.monthsSince} months ago`
                      : `${cycleStats.daysSince} days ago`})
              </span>
            </span>
            {cycleStats.phrase && (
              <>
                <span className="text-muted-foreground ml-2">Cycles</span>
                {/* Same wording as the Trends tab: "28 days, regular". */}
                <span>{cycleStats.phrase}</span>
                <span className="text-muted-foreground text-[11px]">
                  ({cycleStats.gaps} {cycleStats.gaps === 1 ? 'cycle' : 'cycles'})
                </span>
              </>
            )}
          </div>
        )}

        {topSymptoms.daysLogged > 0 && topSymptoms.ranked.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 text-muted-foreground mb-1.5">
              <Activity className="h-3.5 w-3.5" />
              Top symptoms (last 30 days, on {topSymptoms.daysLogged} {topSymptoms.daysLogged === 1 ? 'day' : 'days'} with symptoms)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {topSymptoms.ranked.map(s => (
                <Badge key={s.key} variant="outline" className="text-xs font-normal">
                  {s.label} · {s.count}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {pain.hasData && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="doctor-period-pain">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Period pain (patient-logged, 0-10)
            </span>
            <span className="font-medium">
              {lastPain && lastPain.worst !== null
                ? `Worst ${lastPain.worst}/10 around the period from ${formatDate(parseISO(lastPain.start))}`
                : 'No score around a logged period'}
              {pain.recentLogged > 1 && (
                <span className="text-muted-foreground"> · 7/10 or more in {pain.severePeriods} of the last {pain.recentLogged} periods</span>
              )}
              {pain.limitedPeriods > 0 && (
                <span className="text-muted-foreground"> · limited usual activities in {pain.limitedPeriods} of them</span>
              )}
              {pain.otherPainDays > 0 && (
                <span className="text-muted-foreground"> · {pain.otherPainDays} {pain.otherPainDays === 1 ? 'day' : 'days'} of 4/10 or more outside a period</span>
              )}
            </span>
          </div>
        )}

        {heavy.heavyPeriods > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="doctor-heavy-periods">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Droplet className="h-3.5 w-3.5" aria-hidden="true" />
              Heavy period signs (patient-logged)
            </span>
            <span className="font-medium">
              {heavySigns.join(', ')}
              <span className="text-muted-foreground"> · in {heavy.heavyPeriods} of the last {heavy.recentLogged} periods</span>
            </span>
          </div>
        )}

        {unexpectedShown && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="doctor-unexpected-bleeding">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Droplet className="h-3.5 w-3.5" aria-hidden="true" />
              Bleeding outside the period (patient-logged)
            </span>
            <span className="font-medium">
              {[
                unexpected.afterSexDays.length > 0 && `after sex on ${unexpected.afterSexDays.length} ${unexpected.afterSexDays.length === 1 ? 'day' : 'days'}`,
                unexpected.betweenEpisodes.length > 0 && `between periods ${unexpected.betweenEpisodes.length} ${unexpected.betweenEpisodes.length === 1 ? 'time' : 'times'}`,
              ].filter(Boolean).join(' · ')}
            </span>
          </div>
        )}

        {(lifeStage === 'menopause' || lifeStage === 'post-menopause') && hotFlash.daysWith > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Thermometer className="h-3.5 w-3.5" />
              Hot flashes (last 30 days)
            </span>
            <span className="font-medium">
              {hotFlash.total} total · {hotFlash.daysWith} {hotFlash.daysWith === 1 ? 'day' : 'days'} with flashes
              <span className="text-muted-foreground"> ({(hotFlash.total / hotFlash.daysWith).toFixed(1)} per logged day)</span>
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
