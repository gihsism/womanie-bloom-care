-- Self-service "Forgot password?" (api/_routes/auth/forgot-password.ts and
-- reset-password.ts). One row per emailed reset link.
--
-- Only the SHA-256 of the link's secret is stored, so a database read
-- cannot be turned into a working link. A link works once (used_at) and
-- for one hour (expires_at). Rows go when the account is deleted.
--
-- Additive only: one new table, nothing existing is altered. Until it is
-- applied, "Forgot password?" falls back to "write to support".
--
-- Apply with:  node scripts/apply-migration.mjs db/migrations/028_password_reset_tokens.sql
-- Idempotent: safe to run twice.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx ON password_reset_tokens (user_id);
