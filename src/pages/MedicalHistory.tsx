import { DATE_FMT } from '@/lib/dateFormat';
import { useConfirm } from '@/components/ConfirmDialog';
import { usePrompt } from '@/components/PromptDialog';
import { deleteDocumentConfirm } from '@/lib/confirmCopy';
import { lazy, Suspense, useEffect, useRef, useState, useMemo, useCallback } from 'react';
import ReportChanges from '@/components/records/ReportChanges';
import { DocAnalysisStatus } from '@/components/records/DocAnalysisStatus';
import { fetchAnalysisFailures, withoutFailure, type AnalysisFailures } from '@/lib/analysisStatus';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { localDay } from '@/hooks/useStageProfile';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { emitHealthDataChange, onHealthDataChange } from '@/lib/data-events';
import DocumentUpload from '@/components/dashboard/DocumentUpload';
import ResultSparkline from '@/components/dashboard/ResultSparkline';
import NewDocInsights from '@/components/dashboard/NewDocInsights';
import ShareWithDoctor from '@/components/dashboard/ShareWithDoctor';
import StageLabCards from '@/components/records/StageLabCards';
import type { LifeStage } from '@/components/dashboard/DashboardHeader';
import { normalizeLifeStage } from '@/lib/lifeStage';
import { pregnancyStart } from '@/lib/labWindow';
import { scrollBehavior } from '@/lib/motion';
// IMPORTANT: These custom components provide AI-powered health analysis.
// Do NOT remove these imports — they are used in the health records page below.
// The ones inside the collapsed "More about your results" panel load right
// after the page instead of with it (~100 KB raw off the Records first load).
const CycleImpactSection = lazy(() => import('@/components/dashboard/CycleImpactSection'));
const PersonalizedInsights = lazy(() => import('@/components/dashboard/PersonalizedInsights'));
import CycleUpdateSuggestions from '@/components/dashboard/CycleUpdateSuggestions';
const HealthCategories = lazy(() => import('@/components/dashboard/HealthCategories'));
const SmartRecommendations = lazy(() => import('@/components/dashboard/SmartRecommendations'));
const TestComparisonTable = lazy(() => import('@/components/dashboard/TestComparisonTable'));
import HealthTimeline from '@/components/dashboard/HealthTimeline';
const ResultsRangeChart = lazy(() => import('@/components/dashboard/ResultsRangeChart'));
import DocumentCycleAlert from '@/components/dashboard/DocumentCycleAlert';
import WeeklySummary from '@/components/dashboard/WeeklySummary';
import OverdueTests from '@/components/dashboard/OverdueTests';
import RecheckHints from '@/components/dashboard/RecheckHints';
import HealthTrends from '@/components/dashboard/HealthTrends';
import HealthSummaryWidget from '@/components/dashboard/HealthSummaryWidget';
import { useToast } from '@/hooks/use-toast';
import {
  FileText,
  Pill,
  FlaskConical,
  AlertTriangle,
  Stethoscope,
  ShieldAlert,
  Clock,
  Lightbulb,
  ArrowRight,
  Heart,
  Eye,
  HelpCircle,
  Trash2,
  Pencil,
  RefreshCw,
  Loader2,
  Link2,
  Search,
  ChevronDown,
  ChevronUp,
  Printer,
  MessageCircle,
  ArrowUpDown,
  MoreHorizontal,
  Upload,
} from 'lucide-react';
import { fetchDoctorSentDocuments } from '@/lib/documentFiles';
import { LoadFailed } from '@/components/LoadFailed';
import { currentFlagged, normLabUnit, testKey } from '@/lib/labFlags';
import { deviationPct, parseLabValue, type NumberStyle } from '@/lib/labValue';
import { buildResultTrends, resultDay, resultGauge, stylesFor, summariseTrend, withoutRepeatUploads } from '@/lib/resultTrends';
import { format, differenceInDays, addDays } from 'date-fns';
import {
  type MedicalDataItem,
  type DocumentInfo,
  priorityOrder,
  getStatusInfo,
  getFriendlyName,
  // The "what high / low can mean" note: one shared map (testExplanations).
  generateFallbackNote,
} from '@/lib/medical-utils';

// The chart views pull in recharts (~110 KB gzip); they only show on the
// 'My charts' tab or after tapping a test's Trend, so they load on demand
// (and are prefetched once the page has settled, so taps stay instant).
const loadMyCharts = () => import('@/components/records/MyCharts');
const loadTestTrend = () => import('@/components/records/TestTrend');
const MyCharts = lazy(loadMyCharts);
const TestTrend = lazy(loadTestTrend);

// Render a value with a visual "gauge" showing where it falls in range.
//
// Layout: a 3-zone horizontal bar — 20% under-range red gradient, 60%
// in-range green band, 20% over-range red gradient. The actual value
// is plotted as a marker at its true position, including outside the
// in-range band when applicable. A small relative-deviation label
// ("12% below" / "32% above") makes overshoots concrete instead of
// just clamping the marker to the edge.
function ValueGauge({ value, unit, refRange, status, numberStyle }: { value: string | null; unit: string | null; refRange: string | null; status: string | null; numberStyle?: NumberStyle | null }) {
  if (!value) return <span className="text-sm text-muted-foreground">—</span>;

  // Shared lab parser: "2,9" against "3,5–5,0" (parseFloat read 2 and "5-5").
  const gauge = resultGauge(value, refRange, { style: numberStyle ?? null, unit });
  const hasNumeric = gauge !== null;
  const numVal = gauge?.value ?? NaN;
  const low: number | null = gauge?.low ?? null;
  const high: number | null = gauge?.high ?? null;

  // Map the value onto the bar:
  //   0..20%   → under-range zone (anything below low)
  //   20..80%  → in-range zone (low..high)
  //   80..100% → over-range zone (anything above high)
  // Marker position uses 1.5× the in-range span as the visual extent
  // for under/over zones, then clamps to [0..100] so an extreme
  // outlier still pins to the edge with a label.
  let markerPct: number | null = null;
  let deviationLabel: string | null = null;
  if (hasNumeric && low !== null && high !== null && high > low) {
    const range = high - low;
    if (numVal >= low && numVal <= high) {
      markerPct = 20 + ((numVal - low) / range) * 60;
    } else if (numVal < low) {
      const under = (low - numVal) / range;
      markerPct = Math.max(0, 20 - under * 20 / Math.max(0.5, under));
      // The label is relative to the limit crossed (12 vs 15 = "20% below"),
      // not to the width of the range, which made 12 vs 15-150 read "2% below".
      deviationLabel = `${deviationPct(low - numVal, low, range)}% below`;
    } else {
      const over = (numVal - high) / range;
      markerPct = Math.min(100, 80 + over * 20 / Math.max(0.5, over));
      deviationLabel = `${deviationPct(numVal - high, high, range)}% above`;
    }
  }

  const statusInfo = getStatusInfo(status);

  return (
    <div className="space-y-1">
      <div className="flex items-baseline gap-1.5">
        <span className={`text-lg font-medium tabular-nums ${statusInfo.color}`}>
          {value}
        </span>
        {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
      </div>
      {markerPct !== null && (
        <div className="space-y-0.5 min-w-[140px]">
          <div className="h-2 rounded-full overflow-hidden relative bg-muted">
            <div
              className="absolute inset-y-0 left-0 bg-destructive/10"
              style={{ width: '20%' }}
            />
            <div
              className="absolute inset-y-0 bg-muted/60"
              style={{ left: '20%', width: '60%' }}
            />
            <div
              className="absolute inset-y-0 right-0 bg-destructive/10"
              style={{ width: '20%' }}
            />
            <div
              className={`absolute top-0 h-full w-1.5 rounded-full ${
                status === 'critical' ? 'bg-destructive' :
                status === 'abnormal' ? 'bg-destructive/70' :
                'bg-foreground/35'
              }`}
              style={{ left: `calc(${markerPct}% - 3px)` }}
            />
          </div>
          <div className="flex justify-between text-[0.5625rem] text-muted-foreground">
            {deviationLabel ? (
              <>
                <span className={
                  status === 'critical' ? 'text-destructive font-medium' :
                  status === 'abnormal' ? 'text-destructive font-medium' :
                  ''
                }>
                  {deviationLabel}
                </span>
                <span>your lab's range {refRange}</span>
              </>
            ) : (
              <>
                <span>{low}</span>
                <span>{high}</span>
              </>
            )}
          </div>
        </div>
      )}
      {markerPct === null && refRange && (
        <p className="text-[0.625rem] text-muted-foreground">
          Your lab's range: {refRange} {unit || ''}
        </p>
      )}
    </div>
  );
}

function renderEnhancedSummary(summary: string) {
  const sections = summary.split('\n\n');
  return (
    <div className="space-y-3">
      {sections.map((section, i) => {
        const trimmed = section.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('📋 Key Takeaways:')) {
          const items = trimmed.replace('📋 Key Takeaways:', '').trim().split('\n').filter(l => l.trim());
          return (
            <div key={i} className="bg-primary/5 rounded-xl p-4 border border-primary/10">
              <div className="flex items-center gap-2 mb-2">
                <Lightbulb aria-hidden="true" className="h-4 w-4 text-primary" />
                <span className="label-mono !text-primary">What you should know</span>
              </div>
              <ul className="space-y-2">
                {items.map((item, j) => (
                  <li key={j} className="text-sm leading-relaxed flex items-start gap-2">
                    <span className="text-primary mt-0.5 flex-shrink-0">💡</span>
                    <span>{item.replace(/^[•-]\s*/, '')}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        if (trimmed.startsWith('⚡ Action Items:')) {
          const items = trimmed.replace('⚡ Action Items:', '').trim().split('\n').filter(l => l.trim());
          return (
            <div key={i} className="bg-muted/40 rounded-xl p-4 border border-border">
              <div className="flex items-center gap-2 mb-2">
                <ArrowRight aria-hidden="true" className="h-4 w-4 text-primary" />
                <span className="label-mono">What to do next</span>
              </div>
              <ul className="space-y-2">
                {items.map((item, j) => (
                  <li key={j} className="text-sm leading-relaxed flex items-start gap-2">
                    <span className="text-destructive mt-0.5 flex-shrink-0">→</span>
                    <span>{item.replace(/^[•-]\s*/, '')}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        if (trimmed.startsWith('🔗 Cross-Referenced Patterns:')) {
          const items = trimmed.replace('🔗 Cross-Referenced Patterns:', '').trim().split('\n').filter(l => l.trim());
          return (
            <div key={i} className="bg-primary/5 rounded-xl p-4 border border-primary/20">
              <div className="flex items-center gap-2 mb-2">
                <Link2 aria-hidden="true" className="h-4 w-4 text-primary" />
                <span className="label-mono !text-primary">Cross-Referenced Patterns</span>
              </div>
              <ul className="space-y-2">
                {items.map((item, j) => (
                  <li key={j} className="text-sm leading-relaxed flex items-start gap-2">
                    <span className="flex-shrink-0">{item.match(/^(?:🚨|⚠️|ℹ️)/u)?.[0] || '🔗'}</span>
                    <span>{item.replace(/^(?:🚨|⚠️|ℹ️)\s*/u, '')}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        return (
          <p key={i} className="text-sm leading-relaxed text-foreground/90">{trimmed}</p>
        );
      })}
    </div>
  );
}

// A single result card — friendly, visual, no jargon
function ResultCard({ item, history = [], styles }: { item: MedicalDataItem; history?: MedicalDataItem[]; styles?: Map<string, NumberStyle | null> }) {
  const statusInfo = getStatusInfo(item.status);
  const fallbackNote = generateFallbackNote(item);
  const displayNote = item.notes || fallbackNote;

  // Build sparkline data from this + prior readings of the same test.
  // We parse numeric values from the stored string and drop entries
  // that don't resolve cleanly.
  // Same reading rules as the Trend chart: shared parser ("4,5" = 4.5),
  // this result's unit only, the same reading twice on one day once.
  const sparklinePoints = (() => {
    const all = [item, ...history];
    const out: Array<{ value: number; date: string; status: string | null }> = [];
    const seen = new Set<string>();
    for (const entry of all) {
      if (!entry.value || !entry.date_recorded) continue;
      if (normLabUnit(entry.unit) !== normLabUnit(item.unit)) continue;
      const p = parseLabValue(entry.value, { style: styles?.get(entry.document_id ?? '') ?? null, title: entry.title, unit: entry.unit });
      if (p.kind !== 'number' || p.value == null) continue;
      const id = `${entry.date_recorded.slice(0, 10)}|${p.value}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ value: p.value, date: entry.date_recorded, status: entry.status ?? null });
    }
    return out;
  })();
  const showSparkline = sparklinePoints.length >= 2;
  const sparklineCount = sparklinePoints.length;

  return (
    <div className={`rounded-xl p-4 border ${statusInfo.bgColor} transition-all`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${statusInfo.dot}`} />
            <span className="text-sm font-medium">{getFriendlyName(item.title)}</span>
          </div>
          <Badge variant="outline" className={`text-[0.625rem] px-2 py-0.5 ${statusInfo.color} border-current/20`}>
            {statusInfo.label}
          </Badge>
          {showSparkline && (
            <div className="flex items-center gap-2 mt-2">
              <ResultSparkline points={sparklinePoints} />
              <span className="text-[0.625rem] text-muted-foreground">
                {sparklineCount} reading{sparklineCount > 1 ? 's' : ''}
              </span>
            </div>
          )}
        </div>
        <div className="text-right flex-shrink-0">
          <ValueGauge value={item.value} unit={item.unit} refRange={item.reference_range} status={item.status} numberStyle={styles?.get(item.document_id ?? '') ?? null} />
        </div>
      </div>
      {displayNote && (
        <div className="mt-3 bg-background/60 rounded-lg px-3 py-2.5 border border-border/30">
          <p className="text-sm leading-relaxed text-foreground/80">
            {displayNote}
          </p>
        </div>
      )}
      {/* Possible conditions — only for abnormal/critical */}
      {(item.status === 'abnormal' || item.status === 'critical') &&
        (item.raw_data?.possible_conditions?.length ?? 0) > 0 && (
        <div className="mt-2.5 bg-background/80 rounded-lg px-3 py-2.5 border border-border/40">
          <p className="label-mono mb-1.5 flex items-center gap-1">
            <HelpCircle aria-hidden="true" className="h-3 w-3" />
            What this could mean
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(item.raw_data?.possible_conditions ?? []).map((condition: string, idx: number) => (
              <span key={idx} className={`text-xs px-2.5 py-1 rounded-full border ${
                item.status === 'critical'
                  ? 'bg-destructive/10 text-destructive border-destructive/30'
                  : 'bg-destructive/5 text-destructive border-destructive/20'
              }`}>
                {condition}
              </span>
            ))}
          </div>
          <p className="text-[0.5625rem] text-muted-foreground mt-2 italic">
            ⚕️ These are possibilities, not diagnoses. Only your doctor can make a diagnosis.
          </p>
        </div>
      )}
      {item.date_recorded && (
        <p className="text-[0.625rem] text-muted-foreground mt-2">
          📅 {resultDay(item.date_recorded) ?? format(new Date(item.date_recorded), DATE_FMT)}
        </p>
      )}
    </div>
  );
}

const riskColor = (status: string | null) => {
  if (status === 'critical') return 'bg-destructive/10 text-destructive border-destructive/30';
  if (status === 'abnormal') return 'bg-destructive/5 text-destructive border-destructive/20';
  return 'bg-muted/60 text-muted-foreground border-border';
};

export default function MedicalHistory() {
  const navigate = useNavigate();
  usePageTitle('Records');
  const { user, loading: authLoading } = useAuth();
  const [medicalData, setMedicalData] = useState<MedicalDataItem[]>([]);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  // Documents whose last analysis run failed (id -> plain reason code), so
  // their card says "Analysis failed · tap to retry" at once.
  const [analysisFailures, setAnalysisFailures] = useState<AnalysisFailures>({});
  // Documents a connected doctor sent into her Records: id -> who + note.
  const [fromDoctor, setFromDoctor] = useState<Record<string, { doctor_name: string; note: string | null }>>({});
  const [lifeStage, setLifeStage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // The document list could not be loaded (server/network): say so with a
  // retry instead of "No documents yet", which reads as if her records are gone.
  const [loadFailed, setLoadFailed] = useState(false);
  const [expandedPanels, setExpandedPanels] = useState<Set<string>>(new Set());
  const [reanalyzing, setReanalyzing] = useState(false);
  const [reanalyzeProgress, setReanalyzeProgress] = useState({ done: 0, total: 0 });
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  type DocFilter = 'all' | 'flagged' | 'lab_results' | 'imaging' | 'prescription' | 'consultation_notes';
  const [docFilter, setDocFilter] = useState<DocFilter>('all');
  const [docSearch, setDocSearch] = useState('');
  const { toast } = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const [ask, promptDialog] = usePrompt();
  const [searchParams] = useSearchParams();
  // Three segments: Results (default) | Documents | My charts.
  // ?tab=documents|charts opens one directly; ?doc=<id> opens Documents.
  type Segment = 'results' | 'documents' | 'charts';
  const SEGMENTS = [
    ['results', 'Results'],
    ['documents', 'Documents'],
    ['charts', 'My charts'],
  ] as const satisfies ReadonlyArray<readonly [Segment, string]>;
  const [segment, setSegment] = useState<Segment>(() => {
    const t = searchParams.get('tab');
    if (searchParams.get('doc') || t === 'documents') return 'documents';
    return t === 'charts' ? 'charts' : 'results';
  });
  const [pregnancyDueDate, setPregnancyDueDate] = useState<Date | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [justUploaded, setJustUploaded] = useState(false);
  const [openTrend, setOpenTrend] = useState<string | null>(null);

  // Warm the on-demand chart chunks once first paint is done.
  useEffect(() => {
    const t = setTimeout(() => { loadTestTrend().catch(() => {}); loadMyCharts().catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, []);

  // Deep-link support: when arriving with ?doc=<id>, auto-expand that
  // doc and scroll it into view. Fired once per distinct ?doc= value
  // after the documents list has loaded, and keyed so a user can click
  // the same dashboard row twice in a row and still get the scroll.
  useEffect(() => {
    const target = searchParams.get('doc');
    if (!target || documents.length === 0) return;
    if (!documents.some(d => d.id === target)) return;
    setSegment('documents');
    setExpandedDocId(target);
    // Defer to next paint so the expanded content is in the DOM before
    // we try to scroll it into view.
    requestAnimationFrame(() => {
      const el = document.getElementById(`doc-card-${target}`);
      if (el) el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    });
  }, [searchParams, documents]);

  // Handle cycle update suggestions (e.g., switch to pregnancy mode)
  const handleCycleUpdate = async (suggestion: { type: string; id: string }) => {
    if (!user) return;

    try {
      let newLifeStage: string | null = null;

      switch (suggestion.type) {
        case 'pregnancy_detected':
          newLifeStage = 'pregnancy';
          break;
        case 'menopause_indicator':
          newLifeStage = 'menopause';
          break;
        case 'ovulation_confirmed':
        case 'phase_update':
        case 'cycle_length_adjust':
        case 'irregularity_flag':
          toast({ title: 'Noted', description: 'Your predictions will take this into account.' });
          return;
        default:
          return;
      }

      // Update or create profile
      const { error } = await db
        .from('profiles')
        .upsert({ id: user.id, life_stage: newLifeStage }, { onConflict: 'id' });

      if (error) throw error;

      setLifeStage(newLifeStage);
      toast({
        title: 'Stage changed',
        description: `Switching to ${newLifeStage.replace('-', ' ')} mode...`,
      });

      // Force full page reload to dashboard so profile is re-fetched fresh
      setTimeout(() => {
        window.location.href = '/dashboard';
      }, 1000);
    } catch (error) {
      console.error('Error updating cycle:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Failed to update your mode. Please try again.',
      });
    }
  };

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth/login');
  }, [user, authLoading, navigate]);

  const fetchData = useCallback(async () => {
    try {
      const [medRes, docRes, profileRes] = await Promise.all([
        db.from('current_extracted_data').select('*').eq('user_id', user!.id).order('date_recorded', { ascending: false, nullsFirst: false }),
        db.from('health_documents').select('id, file_name, mime_type, ai_suggested_name, ai_summary, ai_suggested_category, uploaded_at, document_type').eq('user_id', user!.id).order('uploaded_at', { ascending: false }),
        db.from('profiles').select('life_stage, pregnancy_due_date').eq('id', user!.id).single(),
      ]);
      if (medRes.data) setMedicalData(medRes.data as MedicalDataItem[]);
      if (docRes.data) setDocuments(docRes.data);
      setLoadFailed(Boolean(docRes.error));
      // Only asked while a card is waiting for its analysis. null = status
      // not loaded: keep what the cards showed before.
      if (Array.isArray(docRes.data)) {
        if ((docRes.data as DocumentInfo[]).some(d => !d.ai_summary)) {
          const failures = await fetchAnalysisFailures();
          if (failures) setAnalysisFailures(failures);
        } else {
          setAnalysisFailures({});
        }
      }
      // "From Dr X" labels. Best effort: without them the list still works.
      fetchDoctorSentDocuments().then(list => {
        const map: Record<string, { doctor_name: string; note: string | null }> = {};
        for (const d of list) map[d.id] = { doctor_name: d.doctor_name, note: d.note };
        setFromDoctor(map);
      });
      if (profileRes.data) {
        setLifeStage(profileRes.data.life_stage);
        setPregnancyDueDate(localDay(profileRes.data.pregnancy_due_date));
      }
    } catch (error) {
      console.error('Error fetching medical history:', error);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) fetchData();
  }, [user, fetchData]);

  // Self-heal lost analyses (audit #18). A document's analysis is kicked
  // off fire-and-forget at upload time; if that request never reached the
  // server, the doc sits un-analyzed with nothing to retry it. On first
  // load of Health Records we ask the server which of *our* documents are
  // still un-analyzed (it caps attempts via pending_jobs so a genuinely
  // unparseable file gives up instead of re-firing forever) and re-dispatch
  // them under our own session. Runs once per mount.
  const selfHealRef = useRef(false);
  useEffect(() => {
    if (!user || selfHealRef.current) return;
    selfHealRef.current = true;
    (async () => {
      try {
        const resp = await fetch('/api/docs/pending-retries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!resp.ok) return;
        const { retries } = await resp.json();
        if (!Array.isArray(retries) || retries.length === 0) return;
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        for (const r of retries) {
          fetch('/api/analyze-document', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              documentId: r.documentId, userId: user.id,
              fileName: r.fileName,
              mimeType: r.mimeType, timezone: tz,
            }),
            keepalive: true,
          }).catch(() => {});
        }
        // Surface the recovered docs as pending so the poller picks up
        // their results as they land.
        fetchData();
      } catch { /* non-fatal — recovery is best-effort */ }
    })();
  }, [user, fetchData]);

  // Poll for analysis completion while any doc is missing ai_summary.
  // Ref-tracked deadline so refetches don't reset the 3-minute budget.
  // Also tracks the previous pending id set so we can fire a data-
  // change event when a doc transitions from pending → analyzed,
  // letting dashboard widgets refresh without having to poll themselves.
  // Uses exponential backoff (2s → 4s → 8s, cap 10s) so the refetch
  // rate decays while we wait for a 30–90s Claude call.
  const pendingSinceRef = useRef<number | null>(null);
  const prevPendingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const pendingIds = new Set(documents.filter(d => !d.ai_summary).map(d => d.id));
    for (const id of prevPendingRef.current) {
      if (!pendingIds.has(id)) {
        emitHealthDataChange();
        break;
      }
    }
    prevPendingRef.current = pendingIds;
    // A failed analysis won't finish on its own: stop polling for it.
    const waitingIds = [...pendingIds].filter(id => !analysisFailures[id]);

    if (waitingIds.length === 0 || !user) {
      pendingSinceRef.current = null;
      return;
    }
    if (pendingSinceRef.current === null) pendingSinceRef.current = Date.now();

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 2000;
    const tick = () => {
      if (cancelled) return;
      if (pendingSinceRef.current && Date.now() - pendingSinceRef.current > 3 * 60 * 1000) {
        pendingSinceRef.current = null;
        return;
      }
      fetchData();
      delay = Math.min(delay * 2, 10000);
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [documents, analysisFailures, user, fetchData]);

  // Listen for external data changes (e.g. other pages' DocumentUpload)
  // and refetch our own list.
  useEffect(() => {
    return onHealthDataChange(() => {
      if (user) fetchData();
    });
  }, [user, fetchData]);

  const togglePanel = (panel: string) => {
    setExpandedPanels(prev => {
      const next = new Set(prev);
      if (next.has(panel)) next.delete(panel);
      else next.add(panel);
      return next;
    });
  };

  const renameDocument = async (docId: string, currentName: string) => {
    const newName = await ask({
      title: 'Rename document',
      label: 'Document name',
      defaultValue: currentName,
      confirmLabel: 'Rename',
    });
    if (!newName || newName === currentName) return;
    try {
      // The facade returns { error } instead of throwing: without this check a
      // refused rename said "Renamed" and the old name came back on reload.
      // An update that matched no row (document already deleted) returns [].
      const { data, error } = await db.from('health_documents').update({ ai_suggested_name: newName }).eq('id', docId);
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) throw new Error('No document renamed');
      toast({ title: 'Renamed' });
      await fetchData();
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to rename.' });
    }
  };

  const deleteDocument = async (docId: string) => {
    if (!user) return;
    try {
      // Delegate the whole cascade to /api/docs/delete — it runs the
      // extracted_data / document_analyses / health_documents deletes
      // in one transaction and removes the blob afterwards, so the
      // client doesn't need to orchestrate it.
      const resp = await fetch('/api/docs/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: docId }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Delete failed');
      }
      toast({ title: 'Document deleted' });
      await fetchData();
      emitHealthDataChange();
      // The Delete button she pressed is gone with its card: keep keyboard
      // and screen-reader focus on the list (or, if it was the last one,
      // the Upload button) instead of dropping it to the top of the page.
      requestAnimationFrame(() => {
        (document.getElementById('my-documents-heading') ?? document.getElementById('records-upload'))?.focus();
      });
    } catch (error) {
      console.error('Delete error:', error);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to delete document.' });
    }
  };

  const [reanalyzingDoc, setReanalyzingDoc] = useState<string | null>(null);

  const reanalyzeOne = async (doc: DocumentInfo) => {
    if (!user) return;
    setReanalyzingDoc(doc.id);
    // A retry starts from a clean card: "Analyzing…", not the old failure.
    setAnalysisFailures(prev => withoutFailure(prev, doc.id));
    try {
      // Re-analysis is now non-destructive: the backend writes a new
      // document_analyses row and only flips the current flag on success.
      // Prior analyses stay queryable as history.
      await db.functions.invoke('analyze-document', {
        body: { documentId: doc.id, userId: user.id, fileName: doc.file_name, mimeType: doc.mime_type, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      toast({ title: 'Analysis complete', description: doc.ai_suggested_name || doc.file_name });
      await fetchData();
    } catch (err) {
      console.error('Re-analysis failed:', err);
      toast({ variant: 'destructive', title: 'Error', description: 'Analysis failed for this document.' });
      // Picks up the stored reason, so the card shows why at once.
      await fetchData();
    } finally {
      setReanalyzingDoc(null);
    }
  };

  const reanalyzeAll = async () => {
    if (!user || documents.length === 0) return;
    setReanalyzing(true);
    const total = documents.length;
    setReanalyzeProgress({ done: 0, total });
    // No pre-delete — the backend handles versioning. Prior analyses
    // stay queryable until each new one replaces them atomically.

    // Process 5 documents in parallel for speed. Track per-doc
    // outcomes so we can tell the user how it went rather than
    // silently "finishing" when half the fleet actually 429'd or
    // 5xx'd.
    let done = 0;
    let succeeded = 0;
    let failed = 0;
    let rateLimited = false;
    const batch = 5;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (let i = 0; i < total; i += batch) {
      const chunk = documents.slice(i, i + batch);
      const results = await Promise.allSettled(
        chunk.map(doc =>
          fetch('/api/analyze-document', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              documentId: doc.id, userId: user.id,
              fileName: doc.file_name,
              mimeType: doc.mime_type, timezone: tz,
            }),
          }).then(r => ({ ok: r.ok, status: r.status }))
        )
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.ok) {
          succeeded++;
        } else {
          failed++;
          if (r.status === 'fulfilled' && r.value.status === 429) rateLimited = true;
        }
      }
      done += chunk.length;
      setReanalyzeProgress({ done, total });
      if (rateLimited) break; // no point continuing once the daily cap is hit
    }

    await fetchData();
    setReanalyzing(false);

    if (failed === 0) {
      toast({ title: 'All documents re-analyzed', description: `${succeeded} of ${total} complete.` });
    } else if (rateLimited) {
      toast({
        variant: 'destructive',
        title: 'Daily limit reached',
        description: `${succeeded} of ${total} re-analyzed. You can retry the rest tomorrow.`,
      });
    } else {
      toast({
        variant: 'destructive',
        title: 'Some re-analyses failed',
        description: `${succeeded} succeeded, ${failed} failed. Retry from the individual docs.`,
      });
    }
  };

  const stats = useMemo(() => {
    // The same report uploaded twice lists (and counts) its results once.
    const labResults = withoutRepeatUploads(medicalData.filter(i => i.data_type === 'lab_result'));
    const normalLabs = labResults.filter(i => i.status === 'normal' || i.status === 'expected').length;
    const abnormalLabs = labResults.filter(i => i.status === 'abnormal').length;
    const criticalLabs = labResults.filter(i => i.status === 'critical').length;
    const expectedLabs = labResults.filter(i => i.status === 'expected').length;

    const activeConditions = medicalData.filter(i => i.data_type === 'condition' && i.status === 'active');
    const activeMedications = medicalData.filter(i => i.data_type === 'medication' && i.status === 'active');

    // Group labs by panel
    const labsByPanel: Record<string, MedicalDataItem[]> = {};
    labResults.forEach(lab => {
      const rawData = lab.raw_data;
      const panel = rawData?.panel || 'Other Tests';
      if (!labsByPanel[panel]) labsByPanel[panel] = [];
      labsByPanel[panel].push(lab);
    });

    // Sort panels: panels with issues first
    const sortedPanels = Object.entries(labsByPanel).sort((a, b) => {
      const aHasIssue = currentFlagged(a[1]).length > 0;
      const bHasIssue = currentFlagged(b[1]).length > 0;
      if (aHasIssue && !bHasIssue) return -1;
      if (!aHasIssue && bHasIssue) return 1;
      return 0;
    });

    // Each test's history (shared reading rules: decimal commas, latest
    // unit only, a re-uploaded report counted once). Keyed by testKey.
    const labTrendData = buildResultTrends(labResults);
    const repeatedTests = [...labTrendData.entries()].filter(([, info]) => info.data.length >= 2);
    const predictions = repeatedTests.map(([key, info]) => ({ key, ...summariseTrend(key, info) }));
    predictions.sort((a, b) => {
      const order = { worsening: 0, improving: 1, stable: 2 };
      return order[a.trend] - order[b.trend];
    });

    // Health score

    // Checkup timing
    const sortedDates = documents.filter(d => d.uploaded_at).map(d => new Date(d.uploaded_at!)).sort((a, b) => a.getTime() - b.getTime());
    let avgDaysBetweenDocs: number | null = null;
    let nextCheckupEstimate: Date | null = null;
    if (sortedDates.length >= 2) {
      const gaps = [];
      for (let i = 1; i < sortedDates.length; i++) gaps.push(differenceInDays(sortedDates[i], sortedDates[i - 1]));
      avgDaysBetweenDocs = Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length);
      nextCheckupEstimate = addDays(sortedDates[sortedDates.length - 1], avgDaysBetweenDocs);
    }
    const daysSinceLastDoc = sortedDates.length > 0 ? differenceInDays(new Date(), sortedDates[sortedDates.length - 1]) : null;

    return {
      labResults, normalLabs, abnormalLabs, criticalLabs, expectedLabs,
      activeConditions, activeMedications,
      labsByPanel: sortedPanels,
      labTrendData, repeatedTests, predictions,
      avgDaysBetweenDocs, nextCheckupEstimate, daysSinceLastDoc,
    };
  }, [medicalData, documents]);

  // Only the latest reading of each test counts (shared rule, labFlags): a
  // high TSH re-tested normal no longer belongs in "Talk to your doctor about".
  const numberStyles = useMemo(() => stylesFor(medicalData), [medicalData]);
  const flaggedItems = useMemo(() =>
    currentFlagged(medicalData)
      .sort((a, b) => (priorityOrder[a.raw_data?.priority || 'low'] ?? 2) - (priorityOrder[b.raw_data?.priority || 'low'] ?? 2)),
    [medicalData]
  );

  const riskItems = useMemo(
    () => medicalData.filter(d => d.data_type === 'risk_screening' && d.value),
    [medicalData],
  );

  // The user's life stage picks the lab cards and charts shown here.
  const mode: LifeStage = normalizeLifeStage(lifeStage);
  // Pregnancy shows only lab results from this pregnancy (due date − 280
  // days), the same window Home used. Memoised so the card doesn't reload.
  const labSince = useMemo(
    () => (mode === 'pregnancy' ? pregnancyStart(pregnancyDueDate) : null),
    [mode, pregnancyDueDate],
  );

  // Each test's history opens inside its own row. This replaces the old
  // page-wide change list, trend-chart grid and status pie.
  const trendSummaries = new Map(stats.predictions.map(p => [p.key, p]));
  const trendInfoFor = (lab: MedicalDataItem) => {
    const info = stats.labTrendData.get(testKey(lab));
    // The chart is in the latest unit: an older reading in another unit offers none.
    return info && info.data.length >= 2 && normLabUnit(lab.unit) === normLabUnit(info.unit) ? info : null;
  };
  const trendButton = (lab: MedicalDataItem) => {
    const info = trendInfoFor(lab);
    if (!info) return null;
    const open = openTrend === lab.id;
    return (
      <button
        type="button"
        onClick={() => setOpenTrend(open ? null : lab.id)}
        aria-expanded={open}
        className="tap-target inline-flex flex-shrink-0 items-center gap-1 text-[0.6875rem] font-medium text-primary hover:underline"
      >
        {open ? <ChevronUp className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3 w-3" aria-hidden="true" />}
        {open ? 'Hide trend' : `Trend (${info.data.length})`}
        <span className="sr-only"> for {lab.title.trim()}</span>
      </button>
    );
  };
  const trendPanel = (lab: MedicalDataItem) => {
    const info = trendInfoFor(lab);
    if (!info || openTrend !== lab.id) return null;
    return <div className="mt-2"><Suspense fallback={null}><TestTrend info={info} summary={trendSummaries.get(testKey(lab))} /></Suspense></div>;
  };

  const handleUploaded = () => {
    setJustUploaded(true);
    fetchData();
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background p-4 md:p-6 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const hasData = medicalData.length > 0;
  const hasDocuments = documents.length > 0;

  return (
    <main className="min-h-screen bg-background">
    {confirmDialog}
    {promptDialog}
      {/* Header */}
      <div className="border-b border-border bg-card sticky top-0 z-10">
        <div className="px-3 py-3 sm:px-4 sm:py-4 flex items-center gap-2 sm:gap-3">
          {/* Records is a bottom-nav tab: no back arrow (sub-pages keep theirs). */}
          <div className="flex-1 min-w-0">
            <h1 className="text-base sm:font-display text-xl font-medium truncate">Records</h1>
            <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">Your results explained in plain language</p>
          </div>
          <ShareWithDoctor />
          {/* Less-used actions live behind "⋯". Log out lives only in Me. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="tap-target h-8 w-8 sm:h-9 sm:w-9" aria-label="More actions">
                <MoreHorizontal aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="bg-card z-50">
              {hasDocuments && (
                <DropdownMenuItem onClick={reanalyzeAll} disabled={reanalyzing}>
                  <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" />
                  {reanalyzing ? `Analyzing ${reanalyzeProgress.done}/${reanalyzeProgress.total}…` : 'Re-analyze all documents'}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => window.open('/dashboard/health-record/print', '_blank', 'noopener,noreferrer')}>
                <Printer aria-hidden="true" className="mr-2 h-4 w-4" />
                Print my record
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="px-4 py-6 max-w-4xl mx-auto space-y-6">
        {/* Segments + the one primary action. With no documents yet the
            upload button sits in the empty state instead, so there is
            never a second upload banner. */}
        <div className="flex items-center gap-2">
          {/* WAI-ARIA tabs: one panel below shows the selected segment;
              arrow keys / Home / End move between tabs (roving tabindex). */}
          <div role="tablist" aria-label="Records sections" className="flex flex-1 min-w-0 gap-1 rounded-full bg-muted p-1"
            onKeyDown={(e) => {
              const i = SEGMENTS.findIndex(([k]) => k === segment);
              const next = e.key === 'ArrowRight' ? (i + 1) % SEGMENTS.length
                : e.key === 'ArrowLeft' ? (i - 1 + SEGMENTS.length) % SEGMENTS.length
                : e.key === 'Home' ? 0
                : e.key === 'End' ? SEGMENTS.length - 1
                : -1;
              if (next < 0) return;
              e.preventDefault();
              setSegment(SEGMENTS[next][0]);
              document.getElementById(`records-tab-${SEGMENTS[next][0]}`)?.focus();
            }}>
            {SEGMENTS.map(([key, label]) => (
              <button
                key={key}
                id={`records-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={segment === key}
                aria-controls="records-panel"
                tabIndex={segment === key ? 0 : -1}
                onClick={() => setSegment(key)}
                className={`tap-target flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  segment === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {hasDocuments && (
            <Button id="records-upload" size="sm" className="tap-target gap-1.5 flex-shrink-0" onClick={() => setUploadOpen(true)}>
              <Upload aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Upload a document</span>
              <span className="sm:hidden">Upload</span>
            </Button>
          )}
        </div>
        <div id="records-panel" role="tabpanel" aria-labelledby={`records-tab-${segment}`} tabIndex={0} className="space-y-6 focus-visible:outline-none">
        {reanalyzing && (
          <Progress value={reanalyzeProgress.total > 0 ? (reanalyzeProgress.done / reanalyzeProgress.total) * 100 : 0} aria-label="Re-analysis progress" className="h-1.5 bg-muted" />
        )}

        {/* What changed with the document just uploaded */}
        {justUploaded && hasDocuments && <NewDocInsights documents={documents} medicalData={medicalData} />}

        {/* Empty state: one sentence, one button (Results + Documents) */}
        {loadFailed && !hasDocuments && segment !== 'charts' && (
          <LoadFailed
            message="We couldn't load your documents."
            onRetry={() => { setLoading(true); void fetchData(); }}
          />
        )}
        {!loadFailed && !hasDocuments && segment !== 'charts' && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <FileText aria-hidden="true" className="h-8 w-8 text-primary" />
              </div>
              <p className="text-sm text-muted-foreground text-center max-w-sm mb-4">
                No documents yet. Upload a lab result, prescription or report and we'll explain it in plain language.
              </p>
              <Button className="gap-1.5" onClick={() => setUploadOpen(true)}>
                <Upload aria-hidden="true" className="h-4 w-4" />
                Upload a document
              </Button>
            </CardContent>
          </Card>
        )}

        <Suspense fallback={null}>{segment === 'charts' && <MyCharts mode={mode} />}</Suspense>

        {segment === 'documents' && hasDocuments && (
          <Card className="overflow-hidden">
            <div className="p-4 pb-3 flex items-center justify-between">
              <h2 id="my-documents-heading" tabIndex={-1} className="text-sm font-medium focus:outline-none">My Documents ({documents.length})</h2>
            </div>
            {/* Filter chips — quick scoping when the doc list grows
                past a screenful. Counts show inline so the user
                knows what's behind each chip before clicking. */}
            {documents.length > 3 && (() => {
              const allCount = documents.length;
              const flaggedCount = documents.filter(d =>
                medicalData.some(m => m.document_id === d.id && (m.status === 'abnormal' || m.status === 'critical'))
              ).length;
              const labCount = documents.filter(d => d.ai_suggested_category === 'lab_results').length;
              const imagingCount = documents.filter(d => d.ai_suggested_category === 'imaging').length;
              const rxCount = documents.filter(d => d.ai_suggested_category === 'prescription').length;
              const noteCount = documents.filter(d => d.ai_suggested_category === 'consultation_notes').length;
              const chips: Array<{ key: DocFilter; label: string; count: number }> = [
                { key: 'all', label: 'All', count: allCount },
                ...(flaggedCount > 0 ? [{ key: 'flagged' as DocFilter, label: 'Flagged', count: flaggedCount }] : []),
                ...(labCount > 0 ? [{ key: 'lab_results' as DocFilter, label: 'Lab results', count: labCount }] : []),
                ...(imagingCount > 0 ? [{ key: 'imaging' as DocFilter, label: 'Imaging', count: imagingCount }] : []),
                ...(rxCount > 0 ? [{ key: 'prescription' as DocFilter, label: 'Prescription', count: rxCount }] : []),
                ...(noteCount > 0 ? [{ key: 'consultation_notes' as DocFilter, label: 'Notes', count: noteCount }] : []),
              ];
              return (
                <div className="px-4 pb-3 flex gap-1.5 overflow-x-auto -mx-1 px-5">
                  {chips.map(c => (
                    <button
                      key={c.key}
                      type="button"
                      aria-pressed={docFilter === c.key}
                      onClick={() => setDocFilter(c.key)}
                      className={`tap-target flex-shrink-0 text-xs px-3 py-1 rounded-full whitespace-nowrap transition-colors ${
                        docFilter === c.key
                          ? 'bg-primary text-primary-foreground font-medium'
                          : 'bg-muted hover:bg-muted/70 text-muted-foreground'
                      }`}
                    >
                      {c.label} <span className="opacity-70">· {c.count}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
            {documents.length > 5 && (
              <div className="px-4 pb-3">
                <div className="relative">
                  <Search aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input aria-label="Search documents"
                    type="search"
                    placeholder="Search by name, category, or what's inside the analysis…"
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>
            )}
            <div className="divide-y divide-border/50">
              {documents.filter(doc => {
                if (docFilter !== 'all') {
                  if (docFilter === 'flagged') {
                    if (!medicalData.some(m => m.document_id === doc.id && (m.status === 'abnormal' || m.status === 'critical'))) return false;
                  } else if (doc.ai_suggested_category !== docFilter) {
                    return false;
                  }
                }
                if (docSearch.trim()) {
                  const q = docSearch.trim().toLowerCase();
                  const haystack = [
                    doc.ai_suggested_name,
                    doc.file_name,
                    doc.ai_suggested_category,
                    doc.document_type,
                    doc.ai_summary,
                  ].filter(Boolean).join(' ').toLowerCase();
                  if (!haystack.includes(q)) return false;
                }
                return true;
              }).map(doc => {
                const docResults = medicalData.filter(m => m.document_id === doc.id);
                const abnormals = docResults.filter(m => m.status === 'abnormal' || m.status === 'critical').length;
                const isExpanded = expandedDocId === doc.id;
                const categoryIcon = doc.ai_suggested_category === 'lab_results' ? '🧪'
                  : doc.ai_suggested_category === 'imaging' ? '📷'
                  : doc.ai_suggested_category === 'prescription' ? '💊'
                  : doc.ai_suggested_category === 'consultation_notes' ? '📋' : '📄';
                // A doc that's been sitting without an ai_summary for more
                // than the polling window is almost certainly stalled —
                // either Claude failed, the dispatched fetch was dropped,
                // or the result didn't write back. Surface it as a
                // retryable error instead of indefinite "Analyzing…".
                const uploadedMsAgo = doc.uploaded_at ? Date.now() - new Date(doc.uploaded_at).getTime() : 0;
                const analysisStalled = !doc.ai_summary && uploadedMsAgo > 3 * 60 * 1000;

                return (
                  <div key={doc.id} id={`doc-card-${doc.id}`} className="scroll-mt-16">
                    {/* The row is a div so the "tap to retry" status can be its own
                        button (no button inside a button). The expand button sits on
                        the document name and stretches over the whole row (after:inset-0);
                        the retry button sits above it (relative z-10). Same look. */}
                    <div className="relative w-full flex items-center gap-3 py-3 px-4 hover:bg-muted/30 transition-colors text-left">
                      <div aria-hidden="true" className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                        abnormals > 0 ? 'bg-destructive/70' : docResults.length > 0 ? 'bg-foreground/35' : 'bg-muted-foreground/40'
                      }`} />
                      <span className="text-base flex-shrink-0" aria-hidden="true">{categoryIcon}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-describedby={`doc-meta-${doc.id}`}
                            onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                            className="block w-full truncate text-left focus-visible:outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                          >
                            {doc.ai_suggested_name || doc.file_name}
                          </button>
                        </p>
                        <p id={`doc-meta-${doc.id}`} className="text-[0.6875rem] text-muted-foreground flex items-center gap-1.5">
                          <span>{doc.uploaded_at ? format(new Date(doc.uploaded_at), DATE_FMT) : ''}</span>
                          {fromDoctor[doc.id] && (
                            <span className="text-primary font-medium">· From {fromDoctor[doc.id].doctor_name}</span>
                          )}
                          {!doc.ai_summary ? (
                            <DocAnalysisStatus
                              failureReason={analysisFailures[doc.id] ?? null}
                              stalled={analysisStalled}
                              retrying={reanalyzingDoc === doc.id}
                              onRetry={() => reanalyzeOne(doc)}
                            />
                          ) : (
                            <>
                              {docResults.length > 0 && <span>· {docResults.length} results</span>}
                              {abnormals > 0 && <span>· {abnormals} flagged</span>}
                            </>
                          )}
                        </p>
                      </div>
                      {isExpanded ? <ChevronUp aria-hidden="true" className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronDown aria-hidden="true" className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-4 bg-muted/20 border-t border-border/30">
                        {fromDoctor[doc.id] && (
                          <p className="pt-3 text-xs text-muted-foreground">
                            Added by {fromDoctor[doc.id].doctor_name}. It is your record: you can delete it any time.
                            {fromDoctor[doc.id].note && (
                              <span className="block mt-1 italic text-foreground/80">“{fromDoctor[doc.id].note}”</span>
                            )}
                          </p>
                        )}
                        {/* Action buttons — always visible. 44 px touch areas
                            (tap-target); gap-y-4 keeps wrapped rows' areas apart. */}
                        <div className="flex gap-x-2 gap-y-4 py-3 flex-wrap">
                          {/* Opens Ask AI, so a link (A11Y 2026-12-22) */}
                          <Button variant="outline" size="sm" className="tap-target h-7 text-xs gap-1.5" asChild>
                            <Link
                              to={`/dashboard/ai-doctor?q=${encodeURIComponent(`Can you walk me through what my "${doc.ai_suggested_name || doc.file_name}" results mean?`)}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              Ask about this
                            </Link>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="tap-target h-7 text-xs gap-1.5"
                            onClick={(e) => { e.stopPropagation(); reanalyzeOne(doc); }}
                            disabled={reanalyzingDoc === doc.id}
                          >
                            {reanalyzingDoc === doc.id ? <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> : <RefreshCw aria-hidden="true" className="h-3 w-3" />}
                            Re-analyze
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="tap-target h-7 text-xs gap-1.5"
                            onClick={(e) => { e.stopPropagation(); renameDocument(doc.id, doc.ai_suggested_name || doc.file_name); }}
                          >
                            <Pencil aria-hidden="true" className="h-3 w-3" />
                            Rename
                          </Button>
                          <Button variant="outline" size="sm" className="tap-target h-7 text-xs gap-1.5" asChild>
                            <a
                              href={`/dashboard/doc/${doc.id}/print`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Printer className="h-3 w-3" aria-hidden="true" />
                              Print / PDF<span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          </Button>
                          {documents.length > 1 && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="tap-target h-7 text-xs gap-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                                  Compare to…
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="max-w-xs max-h-72 overflow-y-auto">
                                {documents
                                  .filter(other => other.id !== doc.id)
                                  .slice(0, 30)
                                  .map(other => (
                                    <DropdownMenuItem
                                      key={other.id}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(`/dashboard/compare?a=${doc.id}&b=${other.id}`);
                                      }}
                                    >
                                      <div className="flex flex-col gap-0.5 min-w-0">
                                        <span className="text-xs font-medium truncate">
                                          {other.ai_suggested_name || other.file_name}
                                        </span>
                                        {other.uploaded_at && (
                                          <span className="text-[0.625rem] text-muted-foreground">
                                            {format(new Date(other.uploaded_at), DATE_FMT)}
                                          </span>
                                        )}
                                      </div>
                                    </DropdownMenuItem>
                                  ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="tap-target h-7 text-xs gap-1.5 text-destructive hover:text-destructive"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (await confirm(deleteDocumentConfirm(doc.ai_suggested_name || doc.file_name))) {
                                deleteDocument(doc.id);
                              }
                            }}
                          >
                            <Trash2 aria-hidden="true" className="h-3 w-3" />
                            Delete
                          </Button>
                        </div>

                        {/* Top findings hero — what to read first if you
                            read nothing else. Critical before abnormal,
                            tie-broken by AI-assigned priority then by
                            most-recent date_recorded. Each row deep-
                            links into AI Doctor Chat with a finding-
                            specific Ask. Hidden when nothing is
                            flagged on this doc. */}
                        {(() => {
                          const flagged = docResults
                            .filter(r => r.status === 'critical' || r.status === 'abnormal')
                            .map(r => {
                              const raw = (r.raw_data as Record<string, unknown> | null) ?? null;
                              const priorityVal = raw && typeof raw === 'object' ? (raw as { priority?: string }).priority : undefined;
                              const priorityRank = priorityVal === 'high' ? 0 : priorityVal === 'medium' ? 1 : 2;
                              return { ...r, priorityRank };
                            })
                            .sort((a, b) => {
                              const sev = (a.status === 'critical' ? 0 : 1) - (b.status === 'critical' ? 0 : 1);
                              if (sev !== 0) return sev;
                              if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
                              const ta = a.date_recorded ? Date.parse(a.date_recorded) : 0;
                              const tb = b.date_recorded ? Date.parse(b.date_recorded) : 0;
                              return tb - ta;
                            })
                            .slice(0, 3);
                          if (flagged.length === 0) return null;
                          return (
                            <div className="bg-gradient-to-br from-destructive/5 via-destructive/5 to-destructive/5 dark:from-destructive/10 dark:to-transparent rounded-xl p-4 border border-destructive/20 mb-3">
                              <div className="flex items-center gap-2 mb-2">
                                <AlertTriangle aria-hidden="true" className="h-4 w-4 text-destructive" />
                                <p className="label-mono !text-destructive">
                                  Read this first — top {flagged.length} {flagged.length === 1 ? 'finding' : 'findings'}
                                </p>
                              </div>
                              <ul className="space-y-1.5">
                                {flagged.map(f => {
                                  const valueBit = f.value
                                    ? `${f.value}${f.unit ? ' ' + f.unit : ''}`
                                    : '';
                                  return (
                                    <li key={f.id} className="flex items-start gap-2 text-sm">
                                      {/* The two signs differ only by picture: name the
                                          status as the printed record does (PrintDoc). */}
                                      <span className="flex-shrink-0 mt-0.5" aria-hidden="true">
                                        {f.status === 'critical' ? '🚨' : '⚠️'}
                                      </span>
                                      <span className="sr-only">{f.status === 'critical' ? 'Critical: ' : 'Abnormal: '}</span>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-baseline gap-2 flex-wrap">
                                          <span className="font-medium">{getFriendlyName(f.title)}</span>
                                          {valueBit && (
                                            <span className={`text-xs font-mono ${
                                              f.status === 'critical' ? 'text-destructive' :
                                              'text-destructive'
                                            }`}>
                                              {valueBit}
                                            </span>
                                          )}
                                          {f.reference_range && (
                                            <span className="text-[0.625rem] text-muted-foreground">
                                              ref {f.reference_range}
                                            </span>
                                          )}
                                        </div>
                                        {f.notes && (
                                          <p className="text-[0.75rem] text-muted-foreground line-clamp-2 mt-0.5">
                                            {f.notes}
                                          </p>
                                        )}
                                      </div>
                                      <Link
                                        to={`/dashboard/ai-doctor?q=${encodeURIComponent(valueBit
                                          ? `What does my ${getFriendlyName(f.title)} of ${valueBit} mean for me?`
                                          : `What does my ${getFriendlyName(f.title)} result mean for me?`)}`}
                                        className="tap-target flex-shrink-0 inline-flex items-center gap-1 text-[0.6875rem] text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <MessageCircle className="h-3 w-3" aria-hidden="true" />
                                        Ask<span className="sr-only"> about {getFriendlyName(f.title)}</span>
                                      </Link>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          );
                        })()}

                        {/* Compared with her earlier reports, once analysed. */}
                        {doc.ai_summary && docResults.length > 0 && (
                          <ReportChanges documentId={doc.id} rows={medicalData} />
                        )}

                        {/* AI Summary inline */}
                        {doc.ai_summary && (
                          <div className="bg-background rounded-xl p-4 border border-border/40 mb-3">
                            {renderEnhancedSummary(doc.ai_summary)}
                          </div>
                        )}

                        {/* Per-document results */}
                        {docResults.length > 0 && (
                          <div className="space-y-2">
                            <p className="label-mono">{docResults.length} extracted results</p>
                            {docResults
                              .filter(r => r.status === 'abnormal' || r.status === 'critical')
                              .map(item => {
                                const history = medicalData.filter(
                                  m => m.id !== item.id && testKey(m) === testKey(item)
                                );
                                return <ResultCard key={item.id} item={item} history={history} styles={numberStyles} />;
                              })}
                            {(() => {
                              // Group the in-range results by panel for
                              // navigability. A doc with 30+ values in
                              // one flat list is hard to scan; grouping
                              // by panel (CBC / Thyroid / Lipid / …)
                              // halves the cognitive load. Panel name
                              // comes from raw_data.panel populated by
                              // the analyzer; rows without a panel land
                              // in "Other".
                              const normalRows = docResults.filter(
                                r => r.status !== 'abnormal' && r.status !== 'critical'
                              );
                              if (normalRows.length === 0) return null;
                              const byPanel = new Map<string, typeof normalRows>();
                              for (const lab of normalRows) {
                                const raw = lab.raw_data as Record<string, unknown> | null;
                                const panel = raw && typeof raw === 'object' && typeof raw.panel === 'string'
                                  ? raw.panel
                                  : 'Other';
                                const list = byPanel.get(panel) ?? [];
                                list.push(lab);
                                byPanel.set(panel, list);
                              }
                              // Render panels in a stable, useful order:
                              // any panel with >1 row first, by row count
                              // descending, then "Other" last.
                              const panels = [...byPanel.entries()].sort((a, b) => {
                                if (a[0] === 'Other') return 1;
                                if (b[0] === 'Other') return -1;
                                return b[1].length - a[1].length;
                              });
                              return (
                                <div className="space-y-2">
                                  {panels.map(([panel, labs]) => {
                                    const slug = panel
                                      .toLowerCase()
                                      .replace(/&/g, 'and')
                                      .replace(/[^a-z0-9]+/g, '-')
                                      .replace(/^-+|-+$/g, '');
                                    return (
                                      <div key={panel} className="bg-background rounded-lg border border-border/30 overflow-hidden">
                                        <div className="flex items-center justify-between px-3 py-1.5 bg-muted/40">
                                          <p className="label-mono">
                                            {panel} · {labs.length}
                                          </p>
                                          {panel !== 'Other' && (
                                            <Link
                                              to={`/dashboard/panel/${slug}`}
                                              className="tap-target text-[0.625rem] text-primary hover:underline"
                                              onClick={(e) => e.stopPropagation()}
                                            >
                                              View panel<span className="sr-only"> {panel}</span> <span aria-hidden="true">→</span>
                                            </Link>
                                          )}
                                        </div>
                                        <div className="divide-y divide-border/20">
                                          {labs.map(lab => {
                                            const si = getStatusInfo(lab.status);
                                            return (
                                              <div key={lab.id} className="flex items-center gap-2 py-1.5 px-3">
                                                <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${si.dot}`} />
                                                <span className="text-xs flex-1 min-w-0 truncate">{lab.title}</span>
                                                <span className="text-xs font-mono font-medium text-foreground">{lab.value}{lab.unit ? ` ${lab.unit}` : ''}</span>
                                                {lab.reference_range && (
                                                  <span className="text-[0.5625rem] text-muted-foreground hidden sm:inline">({lab.reference_range})</span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                        {!doc.ai_summary && docResults.length === 0 && (
                          <p className="text-xs text-muted-foreground py-2">Not yet analyzed. Click "Re-analyze" to process this document.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
        {segment === 'documents' && hasDocuments && (
          <div id="documents" className="scroll-mt-20">
            <HealthTimeline documents={documents} medicalData={medicalData} />
          </div>
        )}

        {segment === 'results' && hasDocuments && (
          <div className="space-y-6">
              <>
                {/* Your health snapshot, in one line */}
                {hasData && stats.labResults.length > 0 && (
                  <div id="snapshot" className="flex items-center gap-2 text-sm scroll-mt-20">
                    <Heart className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />
                    <p className="text-muted-foreground">
                      <span className="font-medium text-foreground">{stats.labResults.length} result{stats.labResults.length !== 1 ? 's' : ''}</span>
                      {flaggedItems.length > 0
                        ? <> · <span className="font-medium text-destructive">{flaggedItems.length} to talk about with your doctor</span></>
                        : ' · nothing flagged'}
                    </p>
                  </div>
                )}

                {/* ⚠️ Things that need attention — front and center */}
                {flaggedItems.length > 0 && (
                  <div id="attention" className="scroll-mt-20">
                    <h2 className="text-sm font-medium mb-3 flex items-center gap-2">
                      <Eye aria-hidden="true" className="h-4 w-4 text-destructive" />
                      Talk to your doctor about
                    </h2>
                    <div className="space-y-3">
                      {flaggedItems.map(item => (
                        <ResultCard key={item.id} item={item} styles={numberStyles} />
                      ))}
                    </div>
                  </div>
                )}

                {/* AI risk screening: one row; the detail opens on tap */}
                {riskItems.length > 0 && (
                  <Dialog>
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        className="w-full flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-left hover:bg-muted/30 transition-colors"
                      >
                        <ShieldAlert className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />
                        <span className="flex-1 text-sm font-medium">Possible risks to ask about ({riskItems.length})</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[85vh] overflow-y-auto">
                      <DialogHeader>
                        <DialogTitle>Possible risks to ask about</DialogTitle>
                        <DialogDescription>Based on cross-referencing your test results against clinical guidelines.</DialogDescription>
                      </DialogHeader>
                      <div className="grid grid-cols-2 gap-2">
                        {riskItems.map((item, i) => (
                          <div key={i} className={`rounded-lg border px-3 py-2 ${riskColor(item.status)}`}>
                            <div className="label-mono !text-current opacity-70">{item.title}</div>
                            <div className="text-sm font-medium capitalize">{item.value}</div>
                          </div>
                        ))}
                      </div>
                      <p className="text-[0.625rem] text-muted-foreground italic">AI-assessed risk levels. Always confirm with your healthcare provider.</p>
                    </DialogContent>
                  </Dialog>
                )}

                {/* Lab cards for your life stage (moved here from Home) */}
                <StageLabCards mode={mode} labSince={labSince} />

                {/* ============ LAB SUMMARY CARDS (moved here from Home) ============ */}
                {/* Each card hides itself when it has nothing to show. Order: the */}
                {/* week's story, what's due, how results moved (no second list of */}
                {/* flagged results: "Talk to your doctor about" above is that).  */}
                {/* moved, then the overall picture. Their own margins are reset   */}
                {/* so the page's space-y-6 rhythm applies.                        */}
                <div className="space-y-6 [&>*]:!mb-0 empty:hidden">
                  <WeeklySummary />
                  <OverdueTests />
                  <RecheckHints stage={mode} dueDate={pregnancyDueDate} />
                  <HealthTrends showViewAll={false} />
                  <HealthSummaryWidget showViewAll={false} />
                </div>

                {/* ============ DOCUMENT-CYCLE CONNECTION ALERT ============ */}
                <DocumentCycleAlert
                  medicalData={medicalData}
                  lifeStage={lifeStage}
                  onSwitchMode={async (mode) => {
                    if (!user) return;
                    try {
                      await db.from('profiles').upsert({ id: user.id, life_stage: mode }, { onConflict: 'id' });
                      setLifeStage(mode);
                      toast({ title: 'Stage changed', description: `Switching to ${mode.replace('-', ' ')}…` });
                      setTimeout(() => { window.location.href = '/dashboard'; }, 1000);
                    } catch {
                      toast({ variant: 'destructive', title: 'Error', description: 'Failed to switch mode.' });
                    }
                  }}
                />

                {/* Suggests cycle tracker updates based on hormone lab results */}
                <CycleUpdateSuggestions labResults={stats.labResults} lifeStage={lifeStage} onUpdateCycle={handleCycleUpdate} />

                {/* All results grouped by panel — collapsible, friendly */}
                {stats.labsByPanel.length > 0 && (
                  <div id="results" className="scroll-mt-20">
                    <div className="flex items-center gap-2 mb-3">
                      <FlaskConical aria-hidden="true" className="h-4 w-4 text-primary flex-shrink-0" />
                      <h2 className="text-sm font-medium flex-shrink-0">All results</h2>
                      {/* Shrinks instead of pushing the page wider than a phone. */}
                      <div className="relative ml-auto min-w-0 w-40 sm:w-52">
                        <Search aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <input aria-label="Search results"
                          type="text"
                          placeholder="Search results..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="h-8 w-full pl-8 pr-3 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                    </div>
                    <div className="space-y-3">
                      {stats.labsByPanel.map(([panelName, labs]) => {
                        // Filter by search query
                        const filteredLabs = searchQuery
                          ? labs.filter(l => l.title.toLowerCase().includes(searchQuery.toLowerCase()) || (l.notes || '').toLowerCase().includes(searchQuery.toLowerCase()))
                          : labs;
                        if (searchQuery && filteredLabs.length === 0) return null;
                        // Older readings superseded by a newer one of the same test
                        // are history, not something to review (labFlags).
                        const currentOut = currentFlagged(filteredLabs);
                        const currentOutIds = new Set(currentOut.map(l => l.id));
                        const hasIssues = currentOut.length > 0;
                        const allGood = filteredLabs.every(l => l.status === 'normal' || l.status === 'expected');
                        const isExpanded = expandedPanels.has(panelName) || !!searchQuery;

                        return (
                          <Card key={panelName} className={`overflow-hidden ${hasIssues ? 'border-destructive/20' : ''}`}>
                            <button
                              type="button"
                              onClick={() => togglePanel(panelName)}
                              aria-expanded={isExpanded}
                              className="w-full p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors text-left"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full flex-shrink-0 ${hasIssues ? 'bg-destructive/60' : allGood ? 'bg-foreground/25' : 'bg-muted-foreground/40'}`} />
                                <div>
                                  <span className="text-sm font-medium">{panelName}</span>
                                  <p className="text-[0.6875rem] text-muted-foreground">
                                    {filteredLabs.length}{searchQuery ? `/${labs.length}` : ''} test{filteredLabs.length !== 1 ? 's' : ''} — {
                                      hasIssues
                                        ? `${currentOut.length} need${currentOut.length === 1 ? 's' : ''} review`
                                        : 'all look good'
                                    }
                                  </p>
                                </div>
                              </div>
                              <ArrowRight aria-hidden="true" className={`h-4 w-4 text-muted-foreground transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                            </button>
                            {isExpanded && (() => {
                              const sorted = [...filteredLabs].sort((a, b) => {
                                const aPri = a.raw_data?.priority || 'low';
                                const bPri = b.raw_data?.priority || 'low';
                                return (priorityOrder[aPri] ?? 2) - (priorityOrder[bPri] ?? 2);
                              });
                              const abnormals = sorted.filter(l => currentOutIds.has(l.id));
                              const normals = sorted.filter(l => !currentOutIds.has(l.id));

                              return (
                                <div className="px-4 pb-4 border-t border-border/50 pt-3 space-y-3">
                                  {/* Abnormal results — full cards */}
                                  {abnormals.map(lab => (
                                    <div key={lab.id} className="space-y-2">
                                      <ResultCard item={lab} styles={numberStyles} />
                                      {trendButton(lab)}
                                      {trendPanel(lab)}
                                    </div>
                                  ))}

                                  {/* Normal results — compact table */}
                                  {normals.length > 0 && (
                                    <div>
                                      {abnormals.length > 0 && (
                                        <p className="label-mono mb-2">
                                          {normals.length} healthy results
                                        </p>
                                      )}
                                      <div className="space-y-1">
                                        {normals.map(lab => {
                                          const si = getStatusInfo(lab.status);
                                          return (
                                            <div key={lab.id}>
                                              <div className="flex items-center gap-2 py-1 px-2 rounded hover:bg-muted/30">
                                                <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${si.dot}`} />
                                                <span className="text-xs flex-1 min-w-0 truncate">{lab.title}</span>
                                                <span className="text-xs font-mono font-medium text-foreground">{lab.value}{lab.unit ? ` ${lab.unit}` : ''}</span>
                                                {lab.reference_range && (
                                                  <span className="text-[0.5625rem] text-muted-foreground hidden sm:inline">({lab.reference_range})</span>
                                                )}
                                                {trendButton(lab)}
                                              </div>
                                              {trendPanel(lab)}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Active conditions & medications — friendly */}
                {(stats.activeConditions.length > 0 || stats.activeMedications.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {stats.activeConditions.length > 0 && (
                      <Card>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <Stethoscope aria-hidden="true" className="h-4 w-4 text-primary" />
                            <span className="text-sm font-medium">Current Conditions</span>
                          </div>
                          <div className="space-y-2">
                            {stats.activeConditions.map(item => (
                              <div key={item.id} className="bg-primary/5 rounded-xl px-3 py-2.5 border border-primary/10">
                                <span className="text-sm font-medium">📌 {item.title}</span>
                                {item.notes && <p className="text-xs text-muted-foreground mt-1">{item.notes}</p>}
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                    {stats.activeMedications.length > 0 && (
                      <Card>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <Pill aria-hidden="true" className="h-4 w-4 text-primary" />
                            <span className="text-sm font-medium">Your Medications</span>
                          </div>
                          <div className="space-y-2">
                            {stats.activeMedications.map(item => (
                              <div key={item.id} className="bg-primary/5 rounded-xl px-3 py-2.5 border border-primary/10">
                                <span className="text-sm font-medium">💊 {item.title}</span>
                                {item.value && <span className="text-xs text-muted-foreground ml-2">{item.value}</span>}
                                {item.notes && <p className="text-xs text-muted-foreground mt-1">{item.notes}</p>}
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}

                {/* More about your results: the deeper analysis, one tap away. */}
                {/* IMPORTANT: Do NOT remove these components. They are custom-built */}
                {/* and live in src/components/dashboard/.                          */}
                <details className="group rounded-lg border border-border bg-card">
                  <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-medium">
                    <Lightbulb aria-hidden="true" className="h-4 w-4 text-primary" />
                    <span className="flex-1">More about your results</span>
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="space-y-6 border-t border-border p-4">
                {/* ============ VISUAL RANGE CHART ============ */}
                <Suspense fallback={null}><ResultsRangeChart medicalData={medicalData} /></Suspense>

                {/* Health by body system category with per-category scores */}
                <div id="categories" className="scroll-mt-20">
                <Suspense fallback={null}><HealthCategories medicalData={medicalData} /></Suspense>
                </div>

                {/* Detects cycle phase from hormones and explains what each means */}
                <Suspense fallback={null}><CycleImpactSection labResults={stats.labResults} lifeStage={lifeStage} /></Suspense>

                {/* Cross-references multiple test results to surface health patterns */}
                <div id="insights" className="scroll-mt-20">
                <Suspense fallback={null}><PersonalizedInsights medicalData={medicalData} lifeStage={lifeStage} /></Suspense>
                </div>

                {/* Smart recommendations: missing tests, stale results, retests needed */}
                <Suspense fallback={null}><SmartRecommendations medicalData={medicalData} lifeStage={lifeStage} /></Suspense>

                {/* ============ TEST COMPARISON & TRENDS ============ */}
                <div id="trends" className="scroll-mt-20">
                <Suspense fallback={null}><TestComparisonTable medicalData={medicalData} /></Suspense>
                </div>

                {/* Checkup timing */}
                {documents.length >= 2 && (
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <Clock aria-hidden="true" className="h-4 w-4 text-primary" />
                        <span className="font-display text-base font-medium">Your Checkup Pattern</span>
                      </div>
                      <div className="space-y-2">
                        {stats.avgDaysBetweenDocs !== null && (
                          <p className="text-sm text-muted-foreground">
                            📊 You typically get checked every <span className="font-medium text-foreground">{stats.avgDaysBetweenDocs} days</span>
                          </p>
                        )}
                        {stats.daysSinceLastDoc !== null && (
                          <p className="text-sm text-muted-foreground">
                            📅 Your last document was <span className="font-medium text-foreground">{stats.daysSinceLastDoc} days ago</span>
                          </p>
                        )}
                        {stats.nextCheckupEstimate && (
                          <p className="text-sm">
                            {differenceInDays(stats.nextCheckupEstimate, new Date()) > 0
                              ? <>🗓️ Your next checkup might be around <span className="font-medium text-primary">{format(stats.nextCheckupEstimate, DATE_FMT)}</span></>
                              : <>⏰ You might be <span className="font-medium text-destructive">{Math.abs(differenceInDays(stats.nextCheckupEstimate, new Date()))} days overdue</span> for a checkup</>
                            }
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}

                  </div>
                </details>


              </>
          </div>
        )}
        </div>
      </div>

      <DocumentUpload open={uploadOpen} onOpenChange={setUploadOpen} showTrigger={false} onUploaded={handleUploaded} />
    </main>
  );
}
