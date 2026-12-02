-- Private calendar feed (Me -> Calendar): Apple / Google / Outlook subscribe
-- to GET /api/calendar/feed?token=<secret> (api/_routes/calendar/feed.ts).
-- One row per user.
--
-- Only the SHA-256 of the link's secret is stored, so a database read cannot
-- be turned into a working link (the app shows the link once, when it is
-- made). token_hash NULL = the feed is turned off; the old link stops working
-- at once. "Reset link" replaces the hash, so the old link stops working too.
-- prefs = which events the feed carries and whether titles show details:
-- { "visits": true, "period": true, "fertile": false, "checkups": false,
--   "pill": false, "details": false }.
-- NOT in /api/db's ownership map: only /api/me/calendar-feed writes it, always
-- for the session user. Rows go when the account is deleted.
--
-- Additive only: one new table, nothing existing is altered. Until it is
-- applied, Me -> Calendar shows "not available yet".
--
-- Apply with:  node scripts/apply-migration.mjs db/migrations/029_calendar_feeds.sql
-- Idempotent: safe to run twice.
CREATE TABLE IF NOT EXISTS calendar_feeds (
  user_id          TEXT PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
  token_hash       TEXT UNIQUE,
  prefs            JSONB NOT NULL DEFAULT '{"visits": true, "period": true, "fertile": false, "checkups": false, "pill": false, "details": false}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_fetched_at  TIMESTAMPTZ
);
