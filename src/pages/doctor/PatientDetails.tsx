import { formatDate } from '@/lib/dateFormat';
import { lazy, Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { Button } from '@/components/ui/button';
import { LoadFailed } from '@/components/LoadFailed';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useRequireRole } from '@/hooks/useRequireRole';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PenLine } from 'lucide-react';
import { stageLabel } from '@/lib/doctorDashboard';
import { cycleDay, normalizePatientTab, pregnancyWeekFor, type PatientTab } from '@/lib/doctorPatient';
import PatientSummary from '@/components/doctor/patient/PatientSummary';
import PatientResults from '@/components/doctor/patient/PatientResults';
import PatientNotes from '@/components/doctor/patient/PatientNotes';
import PatientVisits from '@/components/doctor/patient/PatientVisits';
import PatientBirthPlan, { type PatientBirthPlanRow } from '@/components/doctor/patient/PatientBirthPlan';
import type { TrendsPayload } from '@/lib/patientTrends';

const CHART_TABS: [PatientTab, string][] = [
  ['summary', 'Summary'], ['trends', 'Trends'], ['results', 'Results'],
  ['documents', 'Documents'], ['notes', 'Notes'], ['visits', 'Visits'],
];

// Two tabs with heavy libraries (charts; formatted analysis text) load when
// the doctor opens them, not with the patient page.
const PatientTrends = lazy(() => import('@/components/doctor/patient/PatientTrends'));
const PatientDocuments = lazy(() => import('@/components/doctor/patient/PatientDocuments'));
import {
  EMPTY_DRAFT,
  type NoteDraft,
  type DoctorNote,
  type HealthDocument,
  type HealthSignal,
  type MedicalDataRow,
  type PatientAppointment,
  type PatientMedicine,
  type PatientProfile,
  type PeriodRecord,
  type PatientVisitQuestions,
} from '@/components/doctor/patient/types';

// The doctor's view of one patient. Header: who she is and where she is
// (stage, pregnancy week, IVF phase) + ONE primary action, "Write a note".
// Below: tabs Summary · Trends · Results · Documents · Notes · Visits.
//
// All data comes from the consent-gated /api/doctors/patient, which 403s
// unless this doctor has an APPROVED connection and logs every fetch to
// chart_access_log for the patient to review.

// Stable empty list: a fresh [] on every chart load would re-render forever
// when the auth user object is recreated (see PatientDetails.test).
const NO_VISIT_QUESTIONS: PatientVisitQuestions[] = [];
const NO_MEDICINES: PatientMedicine[] = [];
const NOTHING: never[] = [];
/** How often an open chart asks whether the patient still shares it. */
const ACCESS_RECHECK_MS = 30_000;

const PatientDetails = () => {
  usePageTitle('Patient');
  const { patientId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { loading, hasRole } = useRequireRole('doctor', '/auth/doctor-login');
  const { user } = useAuth();

  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [healthSignals, setHealthSignals] = useState<HealthSignal[]>([]);
  const [documents, setDocuments] = useState<HealthDocument[]>([]);
  const [doctorNotes, setDoctorNotes] = useState<DoctorNote[]>([]);
  const [appointments, setAppointments] = useState<PatientAppointment[]>([]);
  const [medicalData, setMedicalData] = useState<MedicalDataRow[]>([]);
  const [periodRecords, setPeriodRecords] = useState<PeriodRecord[]>([]);
  const [visitQuestions, setVisitQuestions] = useState<PatientVisitQuestions[]>([]);
  const [medicines, setMedicines] = useState<PatientMedicine[]>([]);
  const [birthPlan, setBirthPlan] = useState<PatientBirthPlanRow | null>(null);
  // Trends load on first open of the tab (own consent-gated endpoint).
  const [trends, setTrends] = useState<{ patientId: string; data: TrendsPayload } | null>(null);
  // Skeleton only until the first answer; a refresh after saving a note
  // keeps the page in place.
  const [hasLoaded, setHasLoaded] = useState(false);
  const [hasAccess, setHasAccess] = useState(false);
  // The chart could not be loaded (server error, no connection). Distinct
  // from "no access" (403): a doctor with an approved patient must not be
  // told the patient has yet to approve her (QA 2026-12-24).
  const [loadFailed, setLoadFailed] = useState(false);
  // The patient revoked access (or the doctor lost her role) while this
  // chart was open: everything is cleared and the page says so.
  const [accessEnded, setAccessEnded] = useState(false);
  const chartShownRef = useRef(false);
  const [activeTab, setActiveTab] = useState<PatientTab>('summary');
  // A row on the Summary tab ("3 results out of range", "New since...") switches
  // tabs. The row that had focus disappears with its tab, so focus goes to the
  // newly selected tab instead of falling back to the top of the page.
  const tabsListRef = useRef<HTMLDivElement>(null);
  const [focusTab, setFocusTab] = useState<PatientTab | null>(null);
  const openTabFromContent = useCallback((tab: PatientTab) => {
    setActiveTab(tab);
    setFocusTab(tab);
  }, []);
  useEffect(() => {
    if (!focusTab) return;
    tabsListRef.current?.querySelector<HTMLElement>(`[data-tab="${focusTab}"]`)?.focus();
    setFocusTab(null);
  }, [focusTab]);
  const [noteFormOpen, setNoteFormOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<NoteDraft>(EMPTY_DRAFT);

  // The primary action works from any tab (it used to open a form that
  // only existed inside the Notes tab, so from Overview it did nothing).
  const writeNote = (title?: string) => {
    if (title) setNoteDraft(d => ({ ...d, title, note_type: 'observation' }));
    setNoteFormOpen(true);
    setActiveTab('notes');
  };

  // Deep links: ?addNote=visit&date=YYYY-MM-DD (from "Add visit note"
  // after closing a visit) and ?tab=<name> (old names still accepted).
  useEffect(() => {
    const intent = searchParams.get('addNote');
    const tab = normalizePatientTab(searchParams.get('tab'));
    if (!intent && !searchParams.has('tab')) return;
    if (intent) {
      const d = new Date(searchParams.get('date') || '');
      const pretty = formatDate(isNaN(d.getTime()) ? new Date() : d);
      writeNote(intent === 'visit' ? `Visit on ${pretty}` : undefined);
    } else if (tab) {
      setActiveTab(tab);
    }
    searchParams.delete('addNote');
    searchParams.delete('date');
    searchParams.delete('tab');
    setSearchParams(searchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Drops every piece of her chart from the page. Revoking takes effect on
  // the server at once, but an open tab kept showing the whole chart until
  // the doctor reloaded (QA 2026-12-24).
  const endAccess = useCallback(() => {
    const ended = chartShownRef.current;
    chartShownRef.current = false;
    setHasAccess(false);
    setLoadFailed(false);
    if (ended) setAccessEnded(true);
    setPatient(null);
    setHealthSignals(NOTHING);
    setDocuments(NOTHING);
    setDoctorNotes(NOTHING);
    setAppointments(NOTHING);
    setMedicalData(NOTHING);
    setPeriodRecords(NOTHING);
    setVisitQuestions(NO_VISIT_QUESTIONS);
    setMedicines(NO_MEDICINES);
    setBirthPlan(null);
    setTrends(null);
    setNoteFormOpen(false);
    setNoteDraft(EMPTY_DRAFT);
  }, []);

  const loadChart = useCallback(async () => {
    // Wait for the role check: a doctor whose role was revoked is sent to
    // the login page without asking for the chart at all.
    if (!user || !patientId || hasRole !== true) return;
    try {
      const resp = await fetch(`/api/doctors/patient?id=${encodeURIComponent(patientId)}`);
      if (resp.status === 403) {
        endAccess();
        return;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      setHasAccess(true);
      setLoadFailed(false);
      chartShownRef.current = true;
      setPatient(payload.profile);
      setHealthSignals(payload.healthSignals || []);
      setDocuments(payload.documents || []);
      setDoctorNotes(payload.notes || []);
      setAppointments(payload.appointments || []);
      setMedicalData(payload.medicalData || []);
      setPeriodRecords(payload.periodRecords || []);
      setVisitQuestions(Array.isArray(payload.visitQuestions) ? payload.visitQuestions : NO_VISIT_QUESTIONS);
      setMedicines(Array.isArray(payload.medicines) ? payload.medicines : NO_MEDICINES);
      setBirthPlan(payload.birthPlan && typeof payload.birthPlan === 'object' ? payload.birthPlan : null);
    } catch (error) {
      console.error('Error loading patient data:', error);
      setLoadFailed(true);
      // A refresh that fails over a chart already on screen keeps the chart
      // and says so; a first load shows the "couldn't load" card below.
      if (chartShownRef.current) {
        toast({ variant: 'destructive', title: 'Could not load this chart', description: 'Please try again.' });
      }
    } finally {
      setHasLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, patientId, hasRole]);

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  // While the chart is open, ask again whether she still shares it: when
  // the tab comes back into view and every 30 s while it is visible. Uses
  // the doctor's own connection list (no chart read, so nothing is added
  // to the patient's access log). Only a definite answer ends access; a
  // network or server error leaves the chart as it is.
  useEffect(() => {
    if (!hasAccess || !patientId) return;
    let alive = true;
    const recheck = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const resp = await fetch('/api/doctors/connections');
        if (!resp.ok) return;
        const body = await resp.json();
        if (!alive || !Array.isArray(body?.connections)) return;
        const stillShared = (body.connections as Array<{ patient_id?: unknown; status?: unknown }>)
          .some(c => c?.patient_id === patientId && c?.status === 'approved');
        if (!stillShared) endAccess();
      } catch {
        // Offline: keep what is on screen; the next check decides.
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void recheck(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = window.setInterval(() => { void recheck(); }, ACCESS_RECHECK_MS);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(timer);
    };
  }, [hasAccess, patientId, endAccess]);

  if (loading || !hasLoaded) {
    return (
      <div className="min-h-screen bg-background">
        <div className="border-b border-border bg-card p-4">
          <Skeleton className="h-6 w-48" />
        </div>
        <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      </div>
    );
  }

  if (loadFailed && !hasAccess) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-4">
        <LoadFailed
          className="max-w-md w-full"
          message="We couldn't load this chart. Check your connection and try again."
          onRetry={() => { setHasLoaded(false); void loadChart(); }}
        />
        <Button asChild variant="ghost">
          <Link to="/doctor/dashboard">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back to patients
          </Link>
        </Button>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-muted-foreground" role={accessEnded ? 'status' : undefined}>
          {accessEnded
            ? "This patient no longer shares her chart with you. To see it again, she needs to give you a new code."
            : "You don't have access to this chart. The patient has to approve your request first."}
        </p>
        <Button asChild>
          <Link to="/doctor/dashboard">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back to patients
          </Link>
        </Button>
      </div>
    );
  }

  const preg = pregnancyWeekFor(patient?.life_stage, patient?.pregnancy_due_date ?? null, Date.now());
  const day = preg ? null : cycleDay(periodRecords, patient?.life_stage ?? null, Date.now());
  const facts = [
    stageLabel(patient?.life_stage) ?? 'Life stage not set',
    preg
      ? `Week ${preg.week} (${preg.daysToDue > 0 ? `${preg.daysToDue} days to due date` : preg.daysToDue === 0 ? 'due today' : `${-preg.daysToDue} days past due`})`
      : null,
    day ? `Cycle day ${day}` : null,
    patient?.ivf_phase ? `IVF: ${patient.ivf_phase}` : null,
  ].filter(Boolean);

  return (
    <main className="min-h-screen bg-background">
      <div className="border-b border-border bg-card sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="sm" className="shrink-0 px-2" asChild>
            <Link to="/doctor/dashboard" aria-label="Back to patients">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold truncate">{patient?.full_name || 'Patient'}</h1>
            {/* Wraps instead of cutting "Cycle day 13" to "Cycle d…" beside the button on a phone. */}
            <p className="text-sm text-muted-foreground">{facts.join(' · ')}</p>
          </div>
          <Button onClick={() => writeNote()} size="sm" className="shrink-0 gap-1.5">
            <PenLine className="h-4 w-4" aria-hidden="true" />
            Write a note
          </Button>
        </div>
      </div>

      <div className="p-4 md:p-6 max-w-3xl mx-auto">
        <Tabs value={activeTab} onValueChange={v => setActiveTab(v as PatientTab)} className="space-y-4">
          {/* Six tabs: two rows of three on a phone, one row from sm up. */}
          <TabsList ref={tabsListRef} aria-label="Patient chart" className="w-full grid grid-cols-3 sm:grid-cols-6 h-auto gap-y-1">
            {CHART_TABS.map(([value, label]) => (
              <TabsTrigger key={value} value={value} data-tab={value} className="text-xs sm:text-sm px-1">{label}</TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="summary">
            <PatientSummary
              medicalData={medicalData}
              documents={documents}
              notes={doctorNotes}
              appointments={appointments}
              signals={healthSignals}
              periodRecords={periodRecords}
              lifeStage={patient?.life_stage ?? null}
              visitQuestions={visitQuestions}
              medicines={medicines}
              profile={patient}
              onOpenTab={openTabFromContent}
            />
            {birthPlan && <div className="mt-4"><PatientBirthPlan row={birthPlan} /></div>}
          </TabsContent>

          <TabsContent value="trends">
            {patientId && (
              <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
                <PatientTrends
                  key={patientId}
                  patientId={patientId}
                  cached={trends?.patientId === patientId ? trends.data : null}
                  onLoaded={data => setTrends({ patientId, data })}
                  onAccessDenied={endAccess}
                />
              </Suspense>
            )}
          </TabsContent>

          <TabsContent value="results">
            <PatientResults medicalData={medicalData} documents={documents} periodRecords={periodRecords} />
          </TabsContent>

          <TabsContent value="documents">
            <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
              <PatientDocuments
                documents={documents}
                patientId={patientId}
                patientName={patient?.full_name}
                onSent={doc => {
                  setDocuments(prev => [{ ...doc, sent_note: doc.notes }, ...prev]);
                  // The analysis lands in a minute or two; pick it up then.
                  window.setTimeout(() => { void loadChart(); }, 90_000);
                }}
              />
            </Suspense>
          </TabsContent>

          <TabsContent value="notes">
            {user && patientId && (
              <PatientNotes
                doctorId={user.id}
                patientId={patientId}
                notes={doctorNotes}
                formOpen={noteFormOpen}
                draft={noteDraft}
                onDraftChange={setNoteDraft}
                onFormOpenChange={setNoteFormOpen}
                onChanged={loadChart}
              />
            )}
          </TabsContent>

          <TabsContent value="visits">
            <PatientVisits appointments={appointments} visitQuestions={visitQuestions} />
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
};

export default PatientDetails;
