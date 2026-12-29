# /api/db: who can reach what (audit 2026-12-24)

`POST /api/db` (`api/_routes/db.ts`) is the generic table route behind the
app's `db.from(...)` facade (`src/integrations/db/client.ts`). This page
lists every table it allows, what each role can do there, which rows it
reaches, and which columns come back.

## The rules that apply to every table

- **Signed in only.** No session gives a 401.
- **Listed tables only.** A table missing from `OWNER_COLUMN` gives a 403.
  So do `__proto__`, `constructor` and similar names.
- **Rows are scoped to the session user on the server.** On select, update
  and delete, the server adds `owner = <session id>` itself. If the client
  names another owner, the request gets a 403 before any query runs. On
  insert and upsert, the owner column is set to the session id. An upsert
  that hits a conflict can only update a row the caller already owns.
  - Tables shared by two people (`appointments`,
    `doctor_patient_connections`) are scoped to rows where the caller is
    either party: `(patient_id = me OR doctor_id = me)`. This is ANDed with
    whatever filters the client sends.
- **Roles add no reach.** `/api/db` scopes by account id, not by role. A
  doctor reads her own rows the same way a patient does. An admin gets
  nothing extra here (admin work goes through `/api/admin/*`). A doctor
  never reads a patient's health rows through `/api/db`. She reads the
  chart through `/api/doctors/patient`, which checks that the connection
  is approved.
- **Column allow-lists (new).** Every row that comes back is cut down on
  the server to the table's readable columns. This covers select (both
  `*` and explicit columns) and the `RETURNING` rows of
  insert/update/upsert/delete. The lists are in `api/_lib/db-columns.ts`.
  A column not on the list never leaves the server, and that includes
  columns the repo does not know about.
- **Filters and sorting on reads (new).** A read may only filter or sort
  on columns it can also read back. Otherwise someone could guess a hidden
  value from which rows match. Breaking this rule gives a 400.
- Filters may only use `eq neq gt gte lt lte in`, at most 20 of them.
  Column names must be plain identifiers. Reads are capped (1000 with
  `.limit()`, 5000 without).
- From 2027-01-19, old app versions that send whole-row writes are refused
  with a 426 (`api/_lib/whole-row-retire.ts`). This applies to
  visit_questions, daily_health_signals, user_app_data, ivf_plans and
  birth_plans (insert, upsert, update), and to medications (upsert,
  update).

## Per table

Ops: S select, I insert, U update, X upsert, D delete. "Own" means the
owner column equals the session id. Hidden columns are kept on the
server. The full column sets come from the repo's schema history: the
Supabase migrations and `types.ts` removed in d8ed8d30, plus
`db/migrations/*.sql`.

### Her health data (patient's own rows; a doctor account only ever sees its own, normally none)

| Table | Owner | Ops | Extra write rules | Readable columns | Hidden |
|---|---|---|---|---|---|
| health_documents | user_id | S I U X D | `file_path` is set on insert only; `uploaded_by_doctor_id` is never client-writable | id, user_id, file_name, file_size, mime_type, document_type, notes, uploaded_at, created_at, updated_at, ai_summary, ai_suggested_name, ai_suggested_category | file_path (Blob URL), file_path_public_legacy (old public URL), uploaded_by_doctor_id (a doctor's account id) |
| medical_extracted_data | user_id | S I U X D | none | id, user_id, document_id, data_type, title, value, unit, reference_range, status, date_recorded, notes, raw_data, created_at, updated_at | analysis_id |
| current_extracted_data (view) | user_id | S (writes fail in the DB) | none | same as medical_extracted_data | analysis_id |
| document_analyses | user_id | S I U X D | none | id, user_id, document_id, name, category, summary, is_current, created_at, updated_at | model |
| daily_health_signals | user_id | S I U X D | whole-row writes retired | all: id, user_id, signal_date, mood, symptoms, discharge, notes, intercourse, created_at, updated_at | none |
| period_tracking | user_id | S I U X D | none | all | none |
| ivf_events | user_id | S I U X D | none | all | none |
| life_events | user_id | S I U X D | none | all | none |
| medications | user_id | S I U X D | whole-row U/X retired | all, including the migration 018/027/030 columns | none |
| babies | user_id | S I U X D | none | all | none |
| birth_records | user_id | S I U X D | none | all | none |
| user_app_data | user_id | S I U X D | whole-row writes retired | all | none |
| visit_questions | user_id | S I U X D | whole-row writes retired | all | none |
| birth_plans | user_id | S I U X D | whole-row writes retired | all | none |
| ivf_plans | user_id | S I U X D | whole-row writes retired | id, user_id, plan, created_at, updated_at | trigger_at, trigger_timezone (set by /api/me/plan for the push scheduler) |
| profiles | id | S I U X D | none | id, full_name, life_stage, pregnancy_due_date, ivf_start_date, ivf_phase, ttc_start_date, created_at, updated_at | none known |
| patient_access_codes | patient_id | S I D | insert must pass `checkAccessCodeInsert` and the code must not be live for anyone else; U/X give a 403 | all: id, patient_id, code, expires_at, is_used, created_at | none |
| user_roles | user_id | S only | read-only (roles are granted by /api/admin/doctors) | all: id, user_id, role, created_at | none |

### Doctor rows (owner = the doctor)

| Table | Owner | Ops | Extra write rules | Readable columns | Hidden |
|---|---|---|---|---|---|
| doctor_profiles | user_id | S U D (no insert or upsert: rows come from /api/auth/doctor-signup) | verification fields, rating, review_count, license_number and is_test_only are protected; revoked or rejected doctors cannot U/X/D | id, user_id, full_name, title, specialty, specialties, bio, years_experience, languages, credentials, avatar_url, practice_address, is_verified, verification_status, verification_note, rating, review_count, submitted_at, created_at, updated_at | license_number, verified_by (the admin's id), verified_at, is_test_only |
| doctor_schedule | doctor_id | S I U X D | writes need the doctor role | all | none |
| consultation_settings | doctor_id | S I U X D | writes need the doctor role; `stripe_account_id` is protected (new) | id, doctor_id, consultation_price, consultation_duration, currency, is_available, video_enabled, created_at, updated_at | stripe_account_id |
| doctor_notes | doctor_id | S I U X D | writes need the doctor role. Insert/upsert also needs an **approved** connection to `patient_id`. Update needs one note by id, a connection that is still approved, and no change to `patient_id` | all | none |

### Shared rows (either party)

| Table | Parties | Ops | Extra write rules | Readable columns (both parties) | Hidden |
|---|---|---|---|---|---|
| appointments | patient_id, doctor_id | S U | no insert (/api/appointments/book), no delete. U is limited to status and notes, and `checkAppointmentUpdate` decides which party may set which status | id, patient_id, doctor_id, scheduled_at, duration, consultation_type, status, notes, created_at, updated_at | payment_intent_id, payment_status, meeting_url |
| doctor_patient_connections | patient_id, doctor_id | S only | read-only (created by redeem-code/book; approved by the patient via /api/connections/respond) | all: id, patient_id, doctor_id, status, connection_type, approved_at, created_at | none |

**Patient and doctor get the same columns.** Each side needs the other's
id to show the row: the doctor's lists are keyed by `patient_id`, and a
visit names its doctor. Once the payment fields are hidden, nothing else
in these rows belongs to one side only.

**What a doctor reaches here.** Since 2026-12-25 the current dashboard
(`DoctorDashboard.tsx`) no longer reads these two tables through
`/api/db`. Her visits come from `GET /api/doctors/appointments` (her own
rows only, none once her doctor role is revoked; keys `id, patient_id,
scheduled_at, duration, consultation_type, status, notes`, with `notes`
sent only on cancelled visits and cut to the cancel reason). Her patient
links, **pending** ones included ("Waiting for the patient to approve"),
come from `/api/doctors/connections`, which also gives the patient's name,
and her stage and uploads only for connections the patient approved. Her
chart comes only from `/api/doctors/patient`, also only when approved.
The `/api/db` reads above stay allowed so older app copies keep working;
the doctor's status/notes updates (cancel, close out a visit) still go
through `/api/db`.

## What was leaking before this change

Before this change, `select('*')` and every `RETURNING *` sent back whole
rows. The only exception was `health_documents.file_path`. Things that
reached the browser but that the app never reads:

- `appointments.payment_intent_id`, `payment_status`, `meeting_url`. Both
  parties got these, including the doctor dashboard's `select('*')`.
- `health_documents.file_path_public_legacy` (if the column was added by
  the rotation script), which is an old public Blob URL. Also
  `uploaded_by_doctor_id`, a doctor's account id.
- `doctor_profiles.verified_by` (the admin's account id), `license_number`,
  `verified_at` and `is_test_only`.
- `consultation_settings.stripe_account_id`. It was also writable by the
  doctor.
- `ivf_plans.trigger_at` / `trigger_timezone`, `document_analyses.model` and
  `medical_extracted_data.analysis_id`.
- Any column added to the live database outside the repo.

Every one of these rows already belonged to the caller (or she was a
party to it). The scoping was sound, so nobody saw another person's rows.
What leaked was extra fields on the caller's own rows.

## How the lists were derived

1. `src/` was scanned for every `db.from('<table>')` chain: explicit
   `.select('a, b')` columns, and `eq/in/gt/.../order` columns on reads.
   `api/_routes/db.columns.test.ts` re-runs this scan and fails if any of
   those columns is not readable. A check that removed `raw_data` made the
   test fail on three screens.
2. Every `select('*')` and `insert(...).select()` was read by hand to see
   which fields the screen uses: doctor dashboard, profile editor and
   setup checklist, consultation settings and schedule, medicine log, baby
   and birth record, life events, cycle calendar, IVF tracker, Medical
   History, TTC start, print pages.
   - `DoctorProfileEditor` and `doctorSetup` check whether the
     `practice_address` key exists, so it stays listed. Reads stay
     `SELECT *` (shaped afterwards) for this reason.
   - `MedicalHistory` and other screens read keys inside `raw_data`
     (panel, priority, is_repeat_test, possible_conditions). `raw_data`
     stays whole.
3. `id`, `created_at`, `updated_at` and the owner columns are readable on
   every table.

## Uncertainties

- **The live schema is not fully in the repo.** The base tables come from
  the Supabase era, and some columns may have been added in the Neon
  console. Any such column is now dropped from responses. This is safe for
  the current app: every field `src/` reads is on the lists. But a future
  screen that reads a new column must add it to
  `api/_lib/db-columns.ts`, and the src scan test only catches explicit
  `.select('...')` lists.
- `life_events` has no `updated_at` in the repo's migration, yet the
  generic update always set it. Against a local Postgres built from the
  repo schema that update failed (42703), and so did renaming a document
  (`health_documents` has no `updated_at` either). Since QA round 7
  (2026-12-25) the update leaves `updated_at` alone on the tables in
  `NO_UPDATED_AT` (`api/_routes/db.ts`): life_events, health_documents,
  medical_extracted_data, current_extracted_data, document_analyses,
  doctor_schedule, patient_access_codes. If a live table does have the
  column, nothing in the app reads it on those tables.
- `current_extracted_data` is a view (`m.*` of medical_extracted_data). Its
  columns follow that table.
- `file_path_public_legacy` exists only if the rotation script's migration
  was run. It is hidden either way.
- The current app never reads `medical_extracted_data` or
  `document_analyses` through `/api/db` (it stopped on 2026-11-27 and
  never did, respectively). They stay allowed, and shaped, so old app
  copies keep working. They could be removed from `OWNER_COLUMN` later.
- `raw_data` holds the AI extraction JSON for one lab value. The app reads
  several keys from it generically, so it is not trimmed key by key.
