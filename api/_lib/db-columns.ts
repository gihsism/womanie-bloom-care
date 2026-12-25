// What /api/db hands back, column by column (QA 2026-12-24).
//
// Every row /api/db returns (select, and the RETURNING rows of insert /
// update / upsert / delete) is cut down to the columns listed here for its
// table. Anything else in the row is dropped on the server, so a column the
// app does not read never leaves it: Blob URLs, payment and Stripe ids, the
// admin's id, internal flags, scheduler fields, the AI model name.
//
// How the lists were made (see docs/api-db-access.md for the full table):
// - the full column set per table comes from the repo's schema history
//   (the Supabase migrations and types.ts removed in d8ed8d30, plus
//   db/migrations/*.sql);
// - a column stays only when src/ reads it: an explicit .select('a, b'),
//   a field read off a select('*') or insert(...).select() row, or a
//   "does this column exist yet" check (doctor_profiles.practice_address);
// - id, the owner column(s), created_at and updated_at stay on every table
//   (keys and timestamps of her own rows; the update path sets updated_at
//   on every table that has one, see NO_UPDATED_AT in api/_routes/db.ts).
//
// Reads keep running as SELECT * and are shaped afterwards. Rewriting '*'
// into a column list would break on a column a migration has not added yet
// (the app probes practice_address and ttc_start_date that way).
//
// Both parties of a shared row (appointments, doctor_patient_connections)
// get the same columns: each side needs the other's id to show the row
// (the doctor's list is keyed by patient_id), and nothing in those rows is
// meant for one side only once the payment fields are gone.
//
// A table missing here is not readable at all: shapeRow() returns {} for
// it, and db-columns.test.ts fails if /api/db allows a table without a list.

const META = ['id', 'created_at', 'updated_at'] as const;

const list = (...cols: string[]): ReadonlySet<string> => new Set([...META, ...cols]);

export const READABLE_COLUMNS: Readonly<Record<string, ReadonlySet<string>>> = {
  // Hidden: file_path (Blob URL, read via /api/docs/file by id),
  // file_path_public_legacy (old public URL kept by
  // scripts/rotate-public-blobs.mjs), uploaded_by_doctor_id (the doctor's
  // account id; the "from Dr X" label comes from /api/me endpoints).
  health_documents: list(
    'user_id', 'file_name', 'file_size', 'mime_type', 'document_type', 'notes', 'uploaded_at',
    'ai_summary', 'ai_suggested_name', 'ai_suggested_category',
  ),
  // Hidden: analysis_id (which analysis run produced the value; the
  // current_extracted_data view already picks the current run).
  // raw_data stays: the app reads panel, priority, is_repeat_test and
  // possible_conditions out of it in several places.
  medical_extracted_data: list(
    'user_id', 'document_id', 'data_type', 'title', 'value', 'unit', 'reference_range', 'status',
    'date_recorded', 'notes', 'raw_data',
  ),
  current_extracted_data: list(
    'user_id', 'document_id', 'data_type', 'title', 'value', 'unit', 'reference_range', 'status',
    'date_recorded', 'notes', 'raw_data',
  ),
  daily_health_signals: list('user_id', 'signal_date', 'mood', 'symptoms', 'discharge', 'notes', 'intercourse'),
  period_tracking: list('user_id', 'period_start_date', 'period_end_date', 'cycle_length'),
  ivf_events: list(
    'user_id', 'title', 'description', 'event_type', 'event_date', 'event_time', 'is_completed',
    'remind_before_minutes',
  ),
  life_events: list('user_id', 'baby_id', 'kind', 'occurred_at', 'ended_at', 'data'),
  medications: list(
    'user_id', 'name', 'dose', 'times_per_day', 'reminder_times', 'stage', 'notes', 'active',
    'started_on', 'stopped_on', 'ends_on', 'pack_size', 'pack_started_on', 'cycle_day_from', 'cycle_day_to',
  ),
  babies: list('user_id', 'name', 'birth_date', 'sex'),
  birth_records: list(
    'user_id', 'baby_id', 'labour_started_at', 'birth_at', 'place', 'delivery_type', 'pain_relief',
    'birth_weight_g', 'birth_length_cm', 'apgar_1', 'apgar_5', 'complications', 'notes', 'document_ids',
  ),
  user_app_data: list('user_id', 'key', 'value'),
  visit_questions: list('user_id', 'appointment_id', 'questions'),
  birth_plans: list('user_id', 'plan', 'shared_with_doctor'),
  // Hidden: trigger_at, trigger_timezone (derived from the plan by
  // /api/me/plan for the push scheduler; the app reads the plan only).
  ivf_plans: list('user_id', 'plan'),
  patient_access_codes: list('patient_id', 'code', 'expires_at', 'is_used'),
  user_roles: list('user_id', 'role'),
  // Not read by the app at all. Hidden: model (which AI model ran).
  document_analyses: list('user_id', 'document_id', 'name', 'category', 'summary', 'is_current'),
  profiles: list('full_name', 'life_stage', 'pregnancy_due_date', 'ivf_start_date', 'ivf_phase', 'ttc_start_date'),
  // Hidden: license_number (checked by the admin, shown only in the admin
  // view), verified_by (the admin's account id), verified_at, is_test_only
  // (test-doctor flag). verification_note stays: the doctor login shows
  // the admin's reason.
  doctor_profiles: list(
    'user_id', 'full_name', 'title', 'specialty', 'specialties', 'bio', 'years_experience', 'languages',
    'credentials', 'avatar_url', 'practice_address', 'is_verified', 'verification_status',
    'verification_note', 'rating', 'review_count', 'submitted_at',
  ),
  doctor_schedule: list('doctor_id', 'day_of_week', 'start_time', 'end_time', 'is_active'),
  doctor_notes: list('doctor_id', 'patient_id', 'title', 'content', 'note_type', 'is_visible_to_patient'),
  // Hidden: stripe_account_id.
  consultation_settings: list(
    'doctor_id', 'consultation_price', 'consultation_duration', 'currency', 'is_available', 'video_enabled',
  ),
  // Hidden: payment_intent_id, payment_status, meeting_url (the patient's
  // visit list shows payment state through /api/me/appointments).
  appointments: list(
    'patient_id', 'doctor_id', 'scheduled_at', 'duration', 'consultation_type', 'status', 'notes',
  ),
  doctor_patient_connections: list('patient_id', 'doctor_id', 'status', 'connection_type', 'approved_at'),
};

export function readableColumns(table: string): ReadonlySet<string> | null {
  return Object.prototype.hasOwnProperty.call(READABLE_COLUMNS, table) ? READABLE_COLUMNS[table] : null;
}

export function isReadableColumn(table: string, column: string): boolean {
  return readableColumns(table)?.has(column) ?? false;
}

/** A copy of the row with only the table's readable columns (that the row has). */
export function shapeRow(table: string, row: unknown): unknown {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
  const allowed = readableColumns(table);
  const out: Record<string, unknown> = {};
  if (!allowed) return out;
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (allowed.has(k)) out[k] = v;
  }
  return out;
}

export function shapeRows(table: string, rows: unknown[]): unknown[] {
  return rows.map(r => shapeRow(table, r));
}
