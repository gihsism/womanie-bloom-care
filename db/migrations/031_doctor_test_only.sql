-- A doctor account that only test accounts (emails ending @womanie.test)
-- can see and book, so booking can be tested on the live site without a
-- real patient ever seeing it (api/_lib/doctor-public.ts, visibleDoctorSql).
-- Every existing doctor gets false = listed as before. Set only by
-- scripts/seed-test-doctor.mjs; /api/db refuses writes to it
-- (PROTECTED_COLUMNS). Additive only. The patient-facing queries read it
-- through to_jsonb, so they keep working before this is applied.
ALTER TABLE doctor_profiles ADD COLUMN IF NOT EXISTS is_test_only BOOLEAN NOT NULL DEFAULT false;
