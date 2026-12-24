// "Readable summary" of the data export (/api/me/export): the same JSON,
// laid out as a plain HTML page she can open in any browser or print.
// Built in the browser from the export file, so it can never contain more
// or less than the JSON she downloads; the JSON stays the complete,
// machine-readable copy (long texts are shortened here, never there).

import { format, isValid, parseISO } from 'date-fns';
import { DATE_FMT, DATE_TIME_FMT } from './dateFormat';

type Json = unknown;

const LABELS: Record<string, string> = {
  user: 'Account',
  profile: 'Profile',
  user_roles: 'Account roles',
  newsletter_subscription: 'Newsletter',
  documents: 'Uploaded documents',
  document_analyses: 'Document analyses',
  document_analysis_jobs: 'Document analyses waiting to run',
  medical_extracted_data: 'Results read from your documents',
  period_tracking: 'Periods',
  daily_health_signals: 'Daily logs (symptoms, mood, temperature...)',
  ivf_events: 'IVF events',
  ivf_plan: 'IVF plan',
  life_events: 'Life events (pregnancy, birth...)',
  medications: 'Medicines, pills and supplements',
  babies: 'Babies',
  birth_records: 'Birth records',
  birth_plan: 'Birth plan',
  app_data: 'Other details and logs saved in the app',
  visit_questions: 'Questions for your visits',
  appointments: 'Appointments',
  doctor_patient_connections: 'Doctor connections',
  patient_access_codes: 'Sharing codes',
  visible_doctor_notes: 'Notes from your doctors',
  chart_access_log: 'When a doctor opened your records',
  chat_messages: 'AI assistant chats',
  chat_feedback: 'Your ratings of AI answers',
  ai_summaries: 'AI summaries of your records',
  consents: 'Privacy policy acceptances',
  sessions: 'Sign-in sessions',
  push_subscriptions: 'Phones with reminders turned on',
  push_sent_log: 'Reminders sent',
  calendar_feed: 'Calendar sync settings',
  admin_actions_about_me: 'Administrator decisions about your account',
  doctor_invites: 'Doctor invitations',
  doctor_profile: 'Doctor profile',
  doctor_authored_notes: 'Notes you wrote as a doctor',
  doctor_schedule: 'Your consultation hours',
  consultation_settings: 'Consultation settings',
  documents_sent_to_patients: 'Documents you sent to patients',
};

const SKIP = new Set(['exported_at', 'notes']);
const MAX_CELL = 400;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Dates as she reads them everywhere else in the app: "3 Oct 2026", and
// timestamps "2 Dec 2026, 11:00" in 24-hour time on this device's clock.
// The JSON keeps the raw machine values (UTC timestamps); before this the
// "readable" page showed them raw too ("2026-12-02T10:00:00.000Z": UTC,
// an hour behind Swiss time in winter). QA 2026-12-24.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/;

export function readableValue(v: string): string {
  if (DATE_ONLY.test(v)) {
    const d = parseISO(v);
    return isValid(d) ? format(d, DATE_FMT) : v;
  }
  if (TIMESTAMP.test(v)) {
    const d = new Date(v.replace(' ', 'T'));
    return isValid(d) ? format(d, DATE_TIME_FMT) : v;
  }
  return v;
}

function cell(v: Json): string {
  if (v === null || v === undefined || v === '') return '';
  const text = typeof v === 'string' ? readableValue(v) : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const short = text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}… (full text in the JSON file)` : text;
  return escapeHtml(short);
}

function table(rows: Record<string, Json>[]): string {
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const head = cols.map(c => `<th>${escapeHtml(c.replace(/_/g, ' '))}</th>`).join('');
  const body = rows.map(r => `<tr>${cols.map(c => `<td>${cell(r[c])}</td>`).join('')}</tr>`).join('\n');
  return `<div class="wrap"><table><thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
}

function isRecord(v: Json): v is Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function section(key: string, value: Json): string {
  const title = escapeHtml(LABELS[key] ?? key.replace(/_/g, ' '));
  if (Array.isArray(value)) {
    const rows = value.map(v => (isRecord(v) ? v : { value: v }));
    return `<h2>${title} <span class="n">(${rows.length})</span></h2>${rows.length ? table(rows) : '<p class="none">Nothing stored.</p>'}`;
  }
  if (isRecord(value)) {
    const items = Object.entries(value).map(([k, v]) => `<tr><th>${escapeHtml(k.replace(/_/g, ' '))}</th><td>${cell(v)}</td></tr>`).join('');
    return `<h2>${title}</h2><div class="wrap"><table class="kv">${items}</table></div>`;
  }
  return `<h2>${title}</h2><p class="none">${value === null || value === undefined ? 'Nothing stored.' : cell(value)}</p>`;
}

/** The whole export as one self-contained HTML page (no scripts, no links out). */
export function buildExportSummaryHtml(data: Record<string, Json>): string {
  const exportedAt = typeof data.exported_at === 'string' ? data.exported_at : new Date().toISOString();
  const keys = Object.keys(data).filter(k => !SKIP.has(k));
  const notes = isRecord(data.notes) ? Object.values(data.notes).filter((n): n is string => typeof n === 'string') : [];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Your Womanie data</title>
<style>
body{font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#222;background:#fff;margin:0 auto;max-width:1100px;padding:16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}
.n,.none,.meta{color:#666;font-weight:normal}.wrap{overflow-x:auto}
table{border-collapse:collapse;font-size:12px;min-width:100%}th,td{border:1px solid #e3e3e3;padding:4px 6px;text-align:left;vertical-align:top;word-break:break-word}
th{background:#f6f6f6}table.kv th{width:30%}
</style></head><body>
<h1>Your Womanie data</h1>
<p class="meta">Exported ${escapeHtml(readableValue(exportedAt))}. Dates and times are shown in this device's time zone, 24-hour clock. This page is a readable copy of the JSON file from Me &rarr; Privacy &amp; your data &rarr; Download my data. The JSON file is the complete copy; very long texts are shortened here.</p>
${notes.map(n => `<p class="meta">${escapeHtml(n)}</p>`).join('\n')}
${keys.map(k => section(k, data[k])).join('\n')}
</body></html>
`;
}

/** Saves `content` as a file through a temporary link (no new tab). */
export function saveFile(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** File-name day: her own calendar day (UTC said "yesterday" after midnight in Zürich). */
export function exportFileDay(now: Date = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

/**
 * What the "Export failed" toast says. It used to show the raw "HTTP 500"
 * or "Failed to fetch"; she gets the reason in words and what to do.
 */
export function exportFailedMessage(status: number | null): string {
  if (status === null) return 'Womanie could not be reached. Check your connection and try again.';
  if (status === 401) return 'You were signed out. Sign in again, then download your data.';
  if (status === 429) return 'Too many downloads in a short time. Please wait a few minutes and try again.';
  return 'Womanie could not prepare your data just now. Nothing was lost; please try again in a few minutes.';
}
