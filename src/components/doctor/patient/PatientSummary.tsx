import { formatDate, formatDateTime, formatWeekdayDayMonth } from '@/lib/dateFormat';
import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Card } from '@/components/ui/card';
import { badgeVariants } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AlertTriangle, Calendar, ChevronDown, ChevronRight, FileText, MessageSquare } from 'lucide-react';
import DoctorPatientTrackingSummary from '@/components/dashboard/DoctorPatientTrackingSummary';
import { flaggedResults, visitSummary, type PatientTab } from '@/lib/doctorPatient';
import type {
  DoctorNote,
  HealthDocument,
  HealthSignal,
  MedicalDataRow,
  PatientAppointment,
  PeriodRecord,
  PatientMedicine,
  PatientProfile,
  PatientVisitQuestions as VisitQuestionsRow,
} from './types';
import PatientVisitBrief from './PatientVisitBrief';
import PatientNewSince from './PatientNewSince';

// Summary tab: one screen that answers "what do I need to know?". First
// the "Before the visit" brief (stage, medicines, mood, questions), then
// "New since last visit", then four
// rows (results out of range, visits, documents, notes), each opening its
// tab, then what the patient tracked herself, then her daily logs folded.

interface Props {
  medicalData: MedicalDataRow[];
  documents: HealthDocument[];
  notes: DoctorNote[];
  appointments: PatientAppointment[];
  signals: HealthSignal[];
  periodRecords: PeriodRecord[];
  lifeStage: string | null;
  /** Questions she saved for her upcoming visits with this doctor. */
  visitQuestions?: VisitQuestionsRow[];
  /** Her active medicines (her own log). */
  medicines?: PatientMedicine[];
  profile?: PatientProfile | null;
  onOpenTab: (tab: PatientTab) => void;
}

const fmtValue = (r: MedicalDataRow) =>
  r.value === null || r.value === '' ? '' : ` ${r.value}${r.unit ? ` ${r.unit}` : ''}`;

const SummaryRow = ({
  icon: Icon,
  title,
  detail,
  onClick,
  tone,
}: {
  icon: typeof FileText;
  title: string;
  detail?: React.ReactNode;
  onClick: () => void;
  tone?: 'alert';
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-start gap-3 p-3 text-left hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  >
    <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${tone === 'alert' ? 'text-amber-600' : 'text-primary'}`} aria-hidden="true" />
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium">{title}</span>
      {detail && <span className="block text-xs text-muted-foreground mt-0.5">{detail}</span>}
    </span>
    <ChevronRight className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
);

const PatientSummary = ({ medicalData, documents, notes, appointments, signals, periodRecords, lifeStage, visitQuestions = [], medicines = [], profile = null, onOpenTab }: Props) => {
  const [logsOpen, setLogsOpen] = useState(false);
  const flagged = flaggedResults(medicalData);
  const { last, next } = visitSummary(appointments, Date.now());
  const newestDoc = documents[0]?.uploaded_at ? new Date(documents[0].uploaded_at) : null;

  const resultsTitle =
    medicalData.length === 0
      ? 'No results yet'
      : flagged.length === 0
      ? 'All latest results in range'
      : `${flagged.length} result${flagged.length === 1 ? '' : 's'} out of range`;

  const visitParts = [
    last ? `Last: ${formatDate(last.scheduled_at)}` : 'No past visits',
    next ? `Next: ${formatDateTime(next.scheduled_at)}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-6">
      <PatientVisitBrief
        profile={profile}
        appointments={appointments}
        periodRecords={periodRecords}
        signals={signals}
        medicines={medicines}
        visitQuestions={visitQuestions}
        medicalData={medicalData}
      />

      <PatientNewSince
        appointments={appointments}
        documents={documents}
        medicalData={medicalData}
        notes={notes}
        signals={signals}
        onOpenTab={onOpenTab}
      />

      <Card className="divide-y">
        <SummaryRow
          icon={flagged.length > 0 ? AlertTriangle : FileText}
          tone={flagged.length > 0 ? 'alert' : undefined}
          title={resultsTitle}
          detail={flagged.length > 0 && (
            <span className="flex flex-wrap gap-1 mt-1">
              {flagged.slice(0, 3).map(r => (
                <span key={r.id} className={cn(badgeVariants({ variant: 'outline' }), 'text-[11px] font-normal')}>
                  {r.title}{fmtValue(r)} · {(r.status || '').toLowerCase()}
                </span>
              ))}
              {flagged.length > 3 && <span className="text-xs">+{flagged.length - 3} more</span>}
            </span>
          )}
          onClick={() => onOpenTab('results')}
        />
        <SummaryRow icon={Calendar} title="Visits" detail={visitParts} onClick={() => onOpenTab('visits')} />
        <SummaryRow
          icon={FileText}
          title={`${documents.length} document${documents.length === 1 ? '' : 's'}`}
          detail={newestDoc ? `Newest ${formatDistanceToNow(newestDoc, { addSuffix: true })}` : 'None uploaded yet'}
          onClick={() => onOpenTab('documents')}
        />
        <SummaryRow
          icon={MessageSquare}
          title={`${notes.length} note${notes.length === 1 ? '' : 's'} from you`}
          detail={notes[0] ? `Latest: ${notes[0].title}` : 'None yet'}
          onClick={() => onOpenTab('notes')}
        />
      </Card>

      {/* What the patient tracked herself. Self-hides empty blocks. */}
      <DoctorPatientTrackingSummary periodRecords={periodRecords} signals={signals} lifeStage={lifeStage} />

      {signals.length > 0 && (
        <Card>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-lg p-3 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            aria-expanded={logsOpen}
            onClick={() => setLogsOpen(o => !o)}
          >
            Daily logs, last 30 days ({signals.length})
            <ChevronDown className={`h-4 w-4 transition-transform ${logsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {logsOpen && (
            <div className="divide-y border-t">
              {signals.map(s => {
                const parts = [
                  s.symptoms?.length ? `Symptoms: ${s.symptoms.join(', ')}` : null,
                  s.mood?.length ? `Mood: ${s.mood.join(', ')}` : null,
                  s.discharge ? `Discharge: ${s.discharge}` : null,
                ].filter(Boolean);
                return (
                  <div key={s.id} className="p-3 text-sm">
                    <p className="font-medium">
                      {formatWeekdayDayMonth(s.signal_date)}
                    </p>
                    {parts.length > 0 && <p className="text-xs text-muted-foreground">{parts.join(' · ')}</p>}
                    {s.notes && <p className="text-xs mt-1">{s.notes}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
};

export default PatientSummary;
