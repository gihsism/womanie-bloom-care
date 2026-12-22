-- DO NOT APPLY - PENDING DECISION (on hold since 2026-12-22).
-- Written by the privacy QA pass of 2026-12-22. It is not to be run until
-- the owner decides to; even then the pre-flight checks below come first.
--
-- Why: "Delete my account" (api/_routes/me/delete-account.ts) deletes her
-- rows and her sessions in one transaction. A write from her OTHER phone that
-- had already passed the session check a moment before (an offline queue
-- flushing, a day-log save) can still land just after that transaction, and
-- most personal tables have no foreign key to auth_users, so the row is
-- accepted: an orphan with her old id that no export or deletion will ever
-- reach again. Only chat_messages, document_analyses, user_roles,
-- password_reset_tokens and calendar_feeds have the key today.
--
-- What: one foreign key per owner column to auth_users(id), ON DELETE
-- CASCADE (the same rows delete-account already deletes, so behaviour does
-- not change), NOT VALID (existing rows are not checked, so the statement
-- cannot fail on old orphans and takes only a brief lock). New inserts and
-- updates ARE checked: a write for a deleted account then fails.
-- Owner columns that deletion deliberately keeps are NOT here:
-- admin_audit_log (pseudonymised) and health_documents.uploaded_by_doctor_id
-- (provenance kept on the patient's record).
--
-- Pre-flight (read-only), run first:
--   1. The column types must match auth_users.id (TEXT). Any row in this
--      result that is not 'text' must be left out of this file:
--        SELECT table_name, column_name, data_type FROM information_schema.columns
--         WHERE table_schema = 'public' AND (table_name, column_name) IN (
--           ('profiles','id'), ('period_tracking','user_id'), ...);
--   2. How many orphans exist already (old accounts deleted before
--      delete-account covered every table, or this race):
--        SELECT count(*) FROM daily_health_signals t
--         WHERE NOT EXISTS (SELECT 1 FROM auth_users u WHERE u.id = t.user_id);
--      (repeat per table). Orphans are personal data nobody can reach: a
--      decision for deleting them is needed (not done here).
--   3. Seeded test accounts (scripts/seed-test-doctor.mjs) must exist in
--      auth_users, or their later edits would start failing.
--
-- Re-runnable: each key is dropped if present, then added. Apply with
--   node scripts/apply-migration.mjs db/migrations/032_owner_foreign_keys.sql

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_id_auth_users_fk;
ALTER TABLE profiles ADD CONSTRAINT profiles_id_auth_users_fk FOREIGN KEY (id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_user_id_auth_users_fk;
ALTER TABLE auth_sessions ADD CONSTRAINT auth_sessions_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE health_documents DROP CONSTRAINT IF EXISTS health_documents_user_id_auth_users_fk;
ALTER TABLE health_documents ADD CONSTRAINT health_documents_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE medical_extracted_data DROP CONSTRAINT IF EXISTS medical_extracted_data_user_id_auth_users_fk;
ALTER TABLE medical_extracted_data ADD CONSTRAINT medical_extracted_data_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE pending_jobs DROP CONSTRAINT IF EXISTS pending_jobs_user_id_auth_users_fk;
ALTER TABLE pending_jobs ADD CONSTRAINT pending_jobs_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE period_tracking DROP CONSTRAINT IF EXISTS period_tracking_user_id_auth_users_fk;
ALTER TABLE period_tracking ADD CONSTRAINT period_tracking_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE daily_health_signals DROP CONSTRAINT IF EXISTS daily_health_signals_user_id_auth_users_fk;
ALTER TABLE daily_health_signals ADD CONSTRAINT daily_health_signals_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE ivf_events DROP CONSTRAINT IF EXISTS ivf_events_user_id_auth_users_fk;
ALTER TABLE ivf_events ADD CONSTRAINT ivf_events_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE life_events DROP CONSTRAINT IF EXISTS life_events_user_id_auth_users_fk;
ALTER TABLE life_events ADD CONSTRAINT life_events_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE medications DROP CONSTRAINT IF EXISTS medications_user_id_auth_users_fk;
ALTER TABLE medications ADD CONSTRAINT medications_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE babies DROP CONSTRAINT IF EXISTS babies_user_id_auth_users_fk;
ALTER TABLE babies ADD CONSTRAINT babies_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE birth_records DROP CONSTRAINT IF EXISTS birth_records_user_id_auth_users_fk;
ALTER TABLE birth_records ADD CONSTRAINT birth_records_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE birth_plans DROP CONSTRAINT IF EXISTS birth_plans_user_id_auth_users_fk;
ALTER TABLE birth_plans ADD CONSTRAINT birth_plans_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE ivf_plans DROP CONSTRAINT IF EXISTS ivf_plans_user_id_auth_users_fk;
ALTER TABLE ivf_plans ADD CONSTRAINT ivf_plans_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE user_app_data DROP CONSTRAINT IF EXISTS user_app_data_user_id_auth_users_fk;
ALTER TABLE user_app_data ADD CONSTRAINT user_app_data_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE visit_questions DROP CONSTRAINT IF EXISTS visit_questions_user_id_auth_users_fk;
ALTER TABLE visit_questions ADD CONSTRAINT visit_questions_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_user_id_auth_users_fk;
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE push_sent_log DROP CONSTRAINT IF EXISTS push_sent_log_user_id_auth_users_fk;
ALTER TABLE push_sent_log ADD CONSTRAINT push_sent_log_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE consent_log DROP CONSTRAINT IF EXISTS consent_log_user_id_auth_users_fk;
ALTER TABLE consent_log ADD CONSTRAINT consent_log_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE chat_feedback DROP CONSTRAINT IF EXISTS chat_feedback_user_id_auth_users_fk;
ALTER TABLE chat_feedback ADD CONSTRAINT chat_feedback_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_profiles DROP CONSTRAINT IF EXISTS doctor_profiles_user_id_auth_users_fk;
ALTER TABLE doctor_profiles ADD CONSTRAINT doctor_profiles_user_id_auth_users_fk FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE patient_access_codes DROP CONSTRAINT IF EXISTS patient_access_codes_patient_id_auth_users_fk;
ALTER TABLE patient_access_codes ADD CONSTRAINT patient_access_codes_patient_id_auth_users_fk FOREIGN KEY (patient_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_patient_connections DROP CONSTRAINT IF EXISTS doctor_patient_connections_patient_id_auth_users_fk;
ALTER TABLE doctor_patient_connections ADD CONSTRAINT doctor_patient_connections_patient_id_auth_users_fk FOREIGN KEY (patient_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_patient_connections DROP CONSTRAINT IF EXISTS doctor_patient_connections_doctor_id_auth_users_fk;
ALTER TABLE doctor_patient_connections ADD CONSTRAINT doctor_patient_connections_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_patient_id_auth_users_fk;
ALTER TABLE appointments ADD CONSTRAINT appointments_patient_id_auth_users_fk FOREIGN KEY (patient_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_doctor_id_auth_users_fk;
ALTER TABLE appointments ADD CONSTRAINT appointments_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_notes DROP CONSTRAINT IF EXISTS doctor_notes_patient_id_auth_users_fk;
ALTER TABLE doctor_notes ADD CONSTRAINT doctor_notes_patient_id_auth_users_fk FOREIGN KEY (patient_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_notes DROP CONSTRAINT IF EXISTS doctor_notes_doctor_id_auth_users_fk;
ALTER TABLE doctor_notes ADD CONSTRAINT doctor_notes_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE chart_access_log DROP CONSTRAINT IF EXISTS chart_access_log_patient_id_auth_users_fk;
ALTER TABLE chart_access_log ADD CONSTRAINT chart_access_log_patient_id_auth_users_fk FOREIGN KEY (patient_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE chart_access_log DROP CONSTRAINT IF EXISTS chart_access_log_doctor_id_auth_users_fk;
ALTER TABLE chart_access_log ADD CONSTRAINT chart_access_log_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE doctor_schedule DROP CONSTRAINT IF EXISTS doctor_schedule_doctor_id_auth_users_fk;
ALTER TABLE doctor_schedule ADD CONSTRAINT doctor_schedule_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE consultation_settings DROP CONSTRAINT IF EXISTS consultation_settings_doctor_id_auth_users_fk;
ALTER TABLE consultation_settings ADD CONSTRAINT consultation_settings_doctor_id_auth_users_fk FOREIGN KEY (doctor_id) REFERENCES auth_users(id) ON DELETE CASCADE NOT VALID;
