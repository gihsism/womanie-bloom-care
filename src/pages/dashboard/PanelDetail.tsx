import { DATE_FMT } from '@/lib/dateFormat';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, FlaskConical, Loader2, MessageCircle, Sparkles, RefreshCw } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { NO_REMOTE_IMAGES } from '@/lib/safeMarkdown';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { usePageTitle } from '@/hooks/usePageTitle';
import { format } from 'date-fns';
import { getFriendlyName } from '@/lib/medical-utils';
import ResultSparkline from '@/components/dashboard/ResultSparkline';
import UserMenu from '@/components/UserMenu';
import { useUserHealthContext } from '@/hooks/useUserHealthContext';
import { hormoneKeyForTitle, assessAmh, getPhaseRange } from '@/lib/hormone-reference';
import { numberStylesByDocument, parseLabValue, labNumber } from '@/lib/labValue';
import { normLabUnit } from '@/lib/labFlags';
import { resultDay } from '@/lib/resultTrends';
import { isKnownPanelSlug, panelSlug } from '@/lib/labPanels';
import { calendarDaysBetween } from '@/lib/calendarDays';

// Panel deep-dive — every reading in one panel (CBC, Thyroid Panel,
// Lipid Panel, …) across every document the user has uploaded,
// grouped by test title with a sparkline per test.
//
// Lifts the data straight off `current_extracted_data` and filters
// by raw_data.panel. Title + unit normalization (sessions 32+33)
// makes "Hemoglobin" rows from different docs collapse into one
// chart correctly.

interface ExtractedRow {
  id: string;
  document_id: string | null;
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  data_type: string | null;
  date_recorded: string | null;
  raw_data: Record<string, unknown> | string | null;
}

interface DocLite {
  id: string;
  ai_suggested_name: string | null;
  file_name: string;
}

const STATUS_TONE: Record<string, string> = {
  critical: 'text-red-700 dark:text-red-300',
  abnormal: 'text-amber-700 dark:text-amber-300',
  normal: 'text-green-700 dark:text-green-300',
  expected: 'text-green-700 dark:text-green-300',
};

function panelFromRow(row: ExtractedRow): string | null {
  const raw = row.raw_data;
  if (!raw) return null;
  let parsed: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw); } catch { return null; }
  } else if (typeof raw === 'object') {
    parsed = raw as Record<string, unknown>;
  }
  if (!parsed) return null;
  return typeof parsed.panel === 'string' ? parsed.panel : null;
}

function unsglug(slug: string): string {
  // Best-effort un-slug for the URL fallback. We always trust the
  // panels we find in the data over this regex; only used when the
  // user has zero rows in the requested panel and we still want to
  // show a sensible heading.
  return slug
    .split('-')
    .filter(Boolean)
    .map(w => (w === 'and' ? '&' : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

interface TestSeries {
  title: string;
  unit: string | null;
  refRange: string | null;
  readings: ExtractedRow[];
  latest: ExtractedRow;
  flagged: number;
}

export default function PanelDetail() {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const healthContext = useUserHealthContext();
  const [rows, setRows] = useState<ExtractedRow[]>([]);
  const [docs, setDocs] = useState<DocLite[]>([]);
  const [periodRecords, setPeriodRecords] = useState<Array<{ period_start_date: string; cycle_length: number }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [aiSummary, setAiSummary] = useState<{ summary: string; cached: boolean; generatedAt: string | null } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [extractedRes, docsRes, periodRes] = await Promise.all([
      db.from('current_extracted_data')
        .select('id, document_id, title, value, unit, reference_range, status, data_type, date_recorded, raw_data')
        .eq('user_id', user.id),
      db.from('health_documents')
        .select('id, ai_suggested_name, file_name')
        .eq('user_id', user.id),
      // Period records let us tag each historical hormone reading
      // with the cycle phase it was drawn in — so a follicular FSH 4
      // gets shown next to the follicular-phase range, not the generic
      // one.
      db.from('period_tracking')
        .select('period_start_date, cycle_length')
        .eq('user_id', user.id)
        .order('period_start_date', { ascending: true }),
    ]);
    setRows((extractedRes.data ?? []) as ExtractedRow[]);
    setDocs((docsRes.data ?? []) as DocLite[]);
    setPeriodRecords((periodRes.data ?? []) as Array<{ period_start_date: string; cycle_length: number }>);
    setLoaded(true);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const panelDisplayName = useMemo(() => {
    if (!slug) return '';
    // Find the canonical name from any matching row, otherwise un-slug.
    for (const r of rows) {
      const p = panelFromRow(r);
      if (p && panelSlug(p) === slug) return p;
    }
    return unsglug(slug);
  }, [rows, slug]);

  const panelKnown = useMemo(
    () => isKnownPanelSlug(slug, rows.map(panelFromRow).filter((p): p is string => Boolean(p))),
    [rows, slug],
  );
  usePageTitle(loaded && !panelKnown ? 'Panel not found' : 'Panel detail');

  // Map a date_recorded → { cycleDay, phase } using the user's logged
  // periods. Returns null when the date doesn't fall inside any
  // recorded cycle (no records before that date, or the cycle was
  // never closed). Cheap enough to compute per render; the period
  // list is small.
  const cyclePhaseForDate = useCallback((dateRecorded: string): { cycleDay: number; phase: 'follicular' | 'midcycle' | 'luteal' } | null => {
    if (!dateRecorded || periodRecords.length === 0) return null;
    const draw = new Date(dateRecorded);
    if (Number.isNaN(draw.getTime())) return null;
    // Find the most recent period_start on or before the draw date.
    let cycleStart: Date | null = null;
    let cycleLen = 28;
    for (let i = periodRecords.length - 1; i >= 0; i--) {
      const ps = new Date(periodRecords[i].period_start_date);
      if (Number.isNaN(ps.getTime())) continue;
      if (ps.getTime() <= draw.getTime()) {
        cycleStart = ps;
        cycleLen = periodRecords[i].cycle_length || 28;
        // Walk forward to confirm there isn't a next period start <= draw.
        if (i + 1 < periodRecords.length) {
          const next = new Date(periodRecords[i + 1].period_start_date);
          if (!Number.isNaN(next.getTime()) && next.getTime() <= draw.getTime()) continue;
        }
        break;
      }
    }
    if (!cycleStart) return null;
    const days = calendarDaysBetween(cycleStart, draw); // calendar days (lib/calendarDays)
    const cycleDay = days + 1;
    // Reject draws too far past the cycle start (the next period was
    // never recorded; this would otherwise label a draw from months
    // later as "luteal day 90" which is nonsense).
    if (cycleDay < 1 || cycleDay > cycleLen + 7) return null;
    const ovulation = cycleLen - 14;
    let phase: 'follicular' | 'midcycle' | 'luteal';
    if (Math.abs(cycleDay - ovulation) <= 2) phase = 'midcycle';
    else if (cycleDay < ovulation) phase = 'follicular';
    else phase = 'luteal';
    return { cycleDay, phase };
  }, [periodRecords]);

  // Each report's own decimal mark decides "1,250" (Swiss 1.25 vs English 1250).
  const styles = useMemo(() => numberStylesByDocument(rows), [rows]);
  const labCtx = useCallback((r: ExtractedRow) => (
    { style: styles.get(r.document_id ?? '') ?? null, title: r.title, unit: r.unit }
  ), [styles]);

  const series = useMemo<TestSeries[]>(() => {
    if (!slug) return [];
    const matching = rows.filter(r => {
      const p = panelFromRow(r);
      return p ? panelSlug(p) === slug : false;
    });
    const byTitle = new Map<string, ExtractedRow[]>();
    for (const r of matching) {
      const list = byTitle.get(r.title) ?? [];
      list.push(r);
      byTitle.set(r.title, list);
    }
    const out: TestSeries[] = [];
    for (const [title, list] of byTitle) {
      const sorted = [...list].sort((a, b) => {
        const ta = a.date_recorded ? Date.parse(a.date_recorded) : 0;
        const tb = b.date_recorded ? Date.parse(b.date_recorded) : 0;
        return tb - ta;
      });
      const latest = sorted[0];
      const flagged = sorted.filter(r => r.status === 'critical' || r.status === 'abnormal').length;
      out.push({
        title,
        unit: latest.unit,
        refRange: latest.reference_range,
        readings: sorted,
        latest,
        flagged,
      });
    }
    out.sort((a, b) => {
      // Most concerning latest status first.
      const aStatus = a.latest.status ?? '';
      const bStatus = b.latest.status ?? '';
      const sevRank: Record<string, number> = { critical: 0, abnormal: 1, normal: 2, expected: 2, informational: 3 };
      const sa = sevRank[aStatus] ?? 4;
      const sb = sevRank[bStatus] ?? 4;
      if (sa !== sb) return sa - sb;
      // Then more readings first (more meaningful trends).
      if (a.readings.length !== b.readings.length) return b.readings.length - a.readings.length;
      return a.title.localeCompare(b.title);
    });
    return out;
  }, [rows, slug]);

  const docName = useCallback((id: string | null): string => {
    if (!id) return '—';
    const d = docs.find(x => x.id === id);
    return d ? (d.ai_suggested_name || d.file_name) : '—';
  }, [docs]);

  if (!loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // An address that is no panel at all (a typo, an old or made-up link)
  // says so, instead of showing an empty panel named after the URL.
  if (!panelKnown) {
    return (
      <div className="min-h-screen bg-background">
        <div className="border-b border-border bg-card sticky top-0 z-10">
          <div className="px-4 py-3 flex items-center gap-3 max-w-4xl mx-auto">
            <Button aria-label="Back" variant="ghost" size="icon" className="tap-target h-8 w-8" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex-1 flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" />
              <h1 className="text-base font-bold truncate">Panel not found</h1>
            </div>
            <UserMenu />
          </div>
        </div>
        <div className="px-4 py-6 max-w-4xl mx-auto">
          <Card className="p-6 text-center space-y-4">
            <p className="text-sm text-muted-foreground">
              There is no results panel at this address. It may come from an old or mistyped link.
            </p>
            <Button variant="outline" onClick={() => navigate('/dashboard/medical-history')}>
              Back to Records
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  const totalReadings = series.reduce((n, s) => n + s.readings.length, 0);
  const totalFlagged = series.reduce((n, s) => n + s.flagged, 0);

  const askAboutPanel = () => {
    const q = `Walk me through my ${panelDisplayName} results. What patterns do you see across my readings, and what should I focus on?`;
    navigate(`/dashboard/ai-doctor?q=${encodeURIComponent(q)}`);
  };

  // Plain function (not useCallback): defined after the !loaded early
  // return, so it must not be a hook; it's only called from onClick.
  const generateAiSummary = async (force: boolean) => {
    if (!panelDisplayName) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/summary/panel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ panel: panelDisplayName, force }),
      });
      const payload = await resp.json();
      if (!resp.ok) {
        throw new Error(payload?.error || `HTTP ${resp.status}`);
      }
      if (payload.summary) {
        setAiSummary({
          summary: payload.summary,
          cached: Boolean(payload.cached),
          generatedAt: typeof payload.generatedAt === 'string' ? payload.generatedAt : null,
        });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to generate summary');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border bg-card sticky top-0 z-10">
        <div className="px-4 py-3 flex items-center gap-3 max-w-4xl mx-auto">
          <Button aria-label="Back" variant="ghost" size="icon" className="tap-target h-8 w-8" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" />
            <h1 className="text-base font-bold truncate">{panelDisplayName}</h1>
          </div>
          {series.length > 0 && (
            <Button size="sm" variant="outline" onClick={askAboutPanel} className="gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" />
              Ask AI
            </Button>
          )}
          <UserMenu />
        </div>
      </div>

      <div className="px-4 py-6 max-w-4xl mx-auto space-y-4">
        {series.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">
            No readings in this panel yet. Upload a document with results and Womanie will categorise them here.
          </Card>
        ) : (
          <>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">
                {series.length} {series.length === 1 ? 'test' : 'tests'} · {totalReadings} {totalReadings === 1 ? 'reading' : 'readings'}
                {totalFlagged > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 font-medium"> · {totalFlagged} flagged</span>
                )}
              </p>
            </Card>

            {/* AI panel narrative — three-section markdown read of
                this panel's history. Manual generate so we don't burn
                Anthropic on every panel page view; cached server-side
                in llm_cache so repeated clicks within the cache
                window come back instantly. */}
            <Card className="p-4 border-l-4 border-l-primary">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <p className="text-sm font-semibold">AI panel insight</p>
                </div>
                {!aiSummary && !aiLoading && (
                  <Button size="sm" variant="outline" onClick={() => generateAiSummary(false)}>
                    Generate
                  </Button>
                )}
                {aiSummary && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="tap-target h-7 gap-1"
                    onClick={() => generateAiSummary(true)}
                    disabled={aiLoading}
                    aria-label="Refresh AI insight"
                  >
                    <RefreshCw className={`h-3 w-3 ${aiLoading ? 'animate-spin' : ''}`} />
                    <span className="text-xs">Refresh</span>
                  </Button>
                )}
              </div>
              {/* Said aloud: the button she tapped goes away while it loads. */}
              <div aria-live="polite">
                {aiLoading && !aiSummary && (
                  <p className="text-xs text-muted-foreground">
                    Reading your {panelDisplayName} history…
                  </p>
                )}
              </div>
              {aiError && (
                <p role="alert" className="text-xs text-destructive">
                  Could not generate summary: {aiError}
                </p>
              )}
              {!aiSummary && !aiLoading && !aiError && (
                <p className="text-xs text-muted-foreground">
                  Click <span className="font-medium">Generate</span> for a 3-section narrative across your {panelDisplayName} readings: what the panel is for, what your readings show (with trends), and what to bring to your next appointment.
                </p>
              )}
              {aiSummary && (
                <div className="prose prose-sm dark:prose-invert max-w-none">
                  <ReactMarkdown disallowedElements={NO_REMOTE_IMAGES}>{aiSummary.summary}</ReactMarkdown>
                </div>
              )}
            </Card>

            <div className="space-y-3">
              {series.map(s => {
                // The latest reading's unit only (spellings of one unit match):
                // a mg/dL value among mmol/L ones is not a jump.
                const sparklinePoints = s.readings
                  .filter(r => r.value && r.date_recorded && normLabUnit(r.unit) === normLabUnit(s.latest.unit))
                  .map(r => {
                    const n = labNumber(r.value, labCtx(r));
                    return {
                      value: n ?? NaN,
                      date: r.date_recorded as string,
                      status: r.status ?? null,
                    };
                  })
                  .filter(p => Number.isFinite(p.value));
                const latestValue = s.latest.value
                  ? `${s.latest.value}${s.latest.unit ? ' ' + s.latest.unit : ''}`
                  : '—';
                const latestTone = STATUS_TONE[s.latest.status ?? ''] ?? '';
                const latestParsed = parseLabValue(s.latest.value, labCtx(s.latest));

                // Personal range: with 3+ numeric readings, compute the
                // user's own min/median/max so they can tell whether a
                // technically-in-range value is unusual *for them*.
                let personalRange: { min: number; median: number; max: number } | null = null;
                if (sparklinePoints.length >= 3) {
                  const sortedVals = [...sparklinePoints].map(p => p.value).sort((a, b) => a - b);
                  const min = sortedVals[0];
                  const max = sortedVals[sortedVals.length - 1];
                  const median = sortedVals.length % 2 === 0
                    ? (sortedVals[sortedVals.length / 2 - 1] + sortedVals[sortedVals.length / 2]) / 2
                    : sortedVals[Math.floor(sortedVals.length / 2)];
                  personalRange = { min, median, max };
                }
                const fmt = (n: number): string => {
                  // Match the precision the latest reading uses so we
                  // don't print 12.300000000001.
                  const sample = latestParsed.value == null ? '' : String(latestParsed.value);
                  const decimals = sample.includes('.') ? sample.split('.')[1].length : 0;
                  return n.toFixed(Math.min(decimals, 3));
                };
                return (
                  <Card key={s.title} className="p-4">
                    <div className="flex items-start gap-3 flex-wrap mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold">{getFriendlyName(s.title)}</p>
                        {s.refRange && (
                          <p className="text-[11px] text-muted-foreground">
                            your lab's range {s.refRange}{s.unit ? ` ${s.unit}` : ''}
                          </p>
                        )}
                        {personalRange && (
                          <p className="text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground/80">your readings:</span>{' '}
                            {fmt(personalRange.min)}–{fmt(personalRange.max)}
                            {' '}<span className="text-muted-foreground">(median {fmt(personalRange.median)})</span>
                          </p>
                        )}
                        {/* Age-anchored expectation for AMH + cycle-phase
                            ranges for the four cycle hormones (FSH, LH,
                            estradiol, progesterone). Shown when we know
                            enough to make the comparison meaningful. */}
                        {(() => {
                          const key = hormoneKeyForTitle(s.title);
                          if (!key) return null;
                          // AMH: age-anchored expectation.
                          if (key === 'amh' && healthContext.age) {
                            const numericLatest = latestParsed.value;
                            if (numericLatest === null) return null;
                            const a = assessAmh(numericLatest, healthContext.age);
                            if (!a) return null;
                            return (
                              <p className="text-[11px] text-muted-foreground">
                                <span className="font-medium text-foreground/80">for ages {a.ageBracket}:</span>{' '}
                                median {a.median} ng/mL (p5 {a.p5} – p95 {a.p95})
                              </p>
                            );
                          }
                          // FSH / LH / Estradiol / Progesterone: ranges
                          // differ by cycle phase, so a single static range
                          // is misleading. Show all four phases so the
                          // patient can match the right one to her draw.
                          const phaseAware: Array<typeof key> = ['fsh', 'lh', 'estradiol', 'progesterone'];
                          if (!phaseAware.includes(key)) return null;
                          const f = getPhaseRange(key, 'follicular');
                          const m2 = getPhaseRange(key, 'midcycle');
                          const l = getPhaseRange(key, 'luteal');
                          const pm = getPhaseRange(key, 'postmenopausal');
                          if (!f || !m2 || !l) return null;
                          return (
                            <p className="text-[11px] text-muted-foreground">
                              <span className="font-medium text-foreground/80">by cycle phase ({f.unit}):</span>{' '}
                              follicular {f.low}–{f.high} ·
                              {' '}midcycle {m2.low}–{m2.high} ·
                              {' '}luteal {l.low}–{l.high}
                              {pm && ` · postmenopausal ${pm.low}–${pm.high}`}
                            </p>
                          );
                        })()}
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-mono font-bold ${latestTone}`}>{latestValue}</p>
                        <p className="text-[11px] text-muted-foreground">latest</p>
                        {latestParsed.check && (
                          <p
                            className="text-[10px] font-medium text-muted-foreground"
                            title={latestParsed.reason ? `Could be read two ways: ${latestParsed.reason}. Check it on the report.` : 'Check this number on the report.'}
                          >
                            check value
                          </p>
                        )}
                      </div>
                      {sparklinePoints.length >= 2 && (
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <ResultSparkline points={sparklinePoints} width={140} height={32} />
                          <span className="text-[10px] text-muted-foreground">
                            {sparklinePoints.length} readings
                          </span>
                        </div>
                      )}
                    </div>

                    <ul className="text-xs space-y-1 border-t border-border/40 pt-2">
                      {s.readings.slice(0, 6).map(r => {
                        const tone = STATUS_TONE[r.status ?? ''] ?? '';
                        const dateLabel = r.date_recorded
                          ? (resultDay(r.date_recorded) ?? format(new Date(r.date_recorded), DATE_FMT))
                          : '—';
                        // Phase chip — only meaningful for cycle hormones.
                        // hormoneKeyForTitle returns null for non-hormones
                        // (CBC, lipids, etc), so the chip naturally hides
                        // outside reproductive panels.
                        const key = hormoneKeyForTitle(s.title);
                        const cyclePhaseKeys: Array<typeof key> = ['fsh', 'lh', 'estradiol', 'progesterone'];
                        const phaseInfo = (key && cyclePhaseKeys.includes(key) && r.date_recorded)
                          ? cyclePhaseForDate(r.date_recorded)
                          : null;
                        const phaseRange = phaseInfo && key
                          ? getPhaseRange(key, phaseInfo.phase)
                          : null;
                        return (
                          <li key={r.id} className="flex items-baseline gap-2">
                            <span className="text-muted-foreground w-24 flex-shrink-0">{dateLabel}</span>
                            <span className={`font-mono ${tone}`}>
                              {r.value}{r.unit ? ` ${r.unit}` : ''}
                            </span>
                            {phaseInfo && (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary"
                                title={
                                  phaseRange
                                    ? `Cycle day ${phaseInfo.cycleDay} · ${phaseInfo.phase} phase range ${phaseRange.low}–${phaseRange.high} ${phaseRange.unit}`
                                    : `Cycle day ${phaseInfo.cycleDay} · ${phaseInfo.phase} phase`
                                }
                              >
                                day {phaseInfo.cycleDay} · {phaseInfo.phase}
                              </span>
                            )}
                            {r.status && r.status !== 'normal' && r.status !== 'expected' && (
                              <span className="text-[10px] text-muted-foreground">({r.status})</span>
                            )}
                            {r.document_id && (
                              <Link
                                to={`/dashboard/medical-history?doc=${r.document_id}`}
                                className="ml-auto text-[11px] text-primary hover:underline truncate max-w-[180px]"
                              >
                                {docName(r.document_id)}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                      {s.readings.length > 6 && (
                        <li className="text-[10px] text-muted-foreground italic">
                          + {s.readings.length - 6} earlier reading{s.readings.length - 6 > 1 ? 's' : ''}
                        </li>
                      )}
                    </ul>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
