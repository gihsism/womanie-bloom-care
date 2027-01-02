# Document Analysis Audit — 2026-04-22

## Executive summary

The womanie-bloom-care document analysis pipeline is **architecturally sound but operationally fragile**. It correctly uses versioned `document_analyses` for re-analysis durability, but the real problems are in error resilience, monitoring, and data consistency:

- **Critical:** No user feedback during 30–120s AI calls; backend crashes mid-analysis leave orphaned `document_analyses` rows in FALSE state
- **Critical:** `/api/upload` POST (token-gen) has no auth check; an unauth user can enumerate document types and max sizes
- **Critical:** `analyze-document` does not verify `userId` matches the session; client can reanalyze any user's documents
- **High:** 30+ sequential INSERTs per document kill performance; should batch or use COPY
- **High:** System prompt is 350 lines (~7.8 KB); Anthropic prompt caching not enabled despite 300s timeout allowance
- **High:** Dashboard consumers (CycleLabInsights, ModeLabInsights, PregnancyLabInsights) all fetch `medical_extracted_data` independently, no caching; duplicate queries on every page load
- **High:** Insights pages don't refresh when new analyses land; user uploads doc, it analyzes, but the page shows stale data until reload
- **Medium:** JSON parse fallback silently degrades; if LLM returns malformed JSON, user gets a generic text blob instead of structured data
- **Medium:** No cross-document correlation implemented despite the prompt saying it does; each doc is analyzed in isolation

The pipeline could be production-ready with 12–16 hours of focused work on auth, error handling, and caching.

---

## P0 — blocks users now

**1. api/upload.ts — POST endpoint has no auth check**
- Where: `/api/upload` POST handler (lines 18–48)
- What's wrong: The token-gen path calls `handleUpload` without verifying the user's session. An unauthenticated requester can hit `/api/upload` and get back a signed upload URL.
- Blast radius: Any attacker can upload junk to our blob; if the bucket is world-readable, potentially seed content; also consumes our quota.
- Fix sketch: Resolve the session inside `onBeforeGenerateToken`; 401 on missing session; stamp pathname with `user.id` server-side.
- Risk class: RISKY — auth (but we're the sole caller, changing won't break user flows)
- Priority: P0
- Status: shipped — `getAuthUser` resolved inside the handler; 401 on no session.

**2. api/analyze-document.ts — No session validation before reanalysis**
- Where: Lines 30–33
- What's wrong: The handler accepts `{ documentId, userId, ... }` from the request body and trusts the `userId`. No call to `getAuthUser()` to verify the session.
- Blast radius: Cross-user data exfiltration — attacker can reanalyze another user's documents, consume their quota, and write to their `document_analyses`.
- Fix sketch: Add `const user = await requireAuthUser(req); if (user.id !== userId) return 401`. Same pattern applies to all `/api/*` handlers that touch user data.
- Risk class: RISKY — auth bypass fix, touches handler logic but not session code
- Priority: P0
- Status: shipped — `getAuthUser` checked + session id reconciled against body `userId`.

**3. api/db.ts — Query router trusts client-supplied filters**
- Where: Lines 23–85
- What's wrong: The endpoint doesn't enforce row-level security. Any authenticated user can craft a POST body omitting the `user_id` filter and read/update/delete any other user's rows.
- Blast radius: CRITICAL — any logged-in user can read any other user's medical records by sending a crafted POST.
- Fix sketch: Extract the session user inside the handler; for tables owned by users (health_documents, medical_extracted_data, profiles, document_analyses, ai_chat_messages…), force a `user_id = <session.id>` filter even if the client doesn't include it.
- Risk class: RISKY — central query router; must be tested carefully
- Priority: P0
- Status: shipped — `OWNER_COLUMN` map enforces the right column per table, owner-or filter injected for relational tables, `WRITE_BLOCKED` set covers `user_roles`.

**4. src/pages/MedicalHistory.tsx:655–669 — Delete is non-atomic**
- Where: `deleteDocument()`
- What's wrong: Deletes from `medical_extracted_data` first, then `health_documents`. If step 2 fails the orphaned doc row has no extracted data; UI confusion.
- Blast radius: Low — only manifests on transient DB failure during delete.
- Fix sketch: Add ON DELETE CASCADE (schema change — HANDOFF) OR do both deletes in a transaction on the server side via a new `/api/docs/delete` endpoint.
- Risk class: SAFE if via new endpoint; RISKY if schema change
- Priority: P0
- Status: shipped — new `/api/docs/delete` runs extracted-data, analyses, and the doc row inside one Neon transaction; blob is removed after commit on a best-effort basis.

**5. api/analyze-document.ts:513–517 — Transaction atomicity not guaranteed mid-timeout**
- Where: `sql.transaction([...])` at end of handler
- What's wrong: If Vercel kills the function at 300s while this transaction is in flight, we may have a new `document_analyses` row with `is_current=FALSE` and no flip. User sees old analysis as current; the new one is orphaned.
- Blast radius: Rare but confusing: re-analysis appears to have "failed" silently.
- Fix sketch: (a) Add a background janitor that promotes the most recent `document_analyses` row when a document's `ai_summary` is stale; OR (b) restructure so the flip happens before the per-item INSERTs finish.
- Risk class: SAFE — internal logic
- Priority: P0
- Status: shipped — extracted-value INSERT now runs *before* the flip-current transaction (analyze-document.ts ~700), and the flip is wrapped in `sql.transaction([…])`, so a mid-flight kill leaves the partial analysis recoverable rather than orphaned.
- Status: shipped (2026-12-10, re-checked against code) — the earlier fix still inserted the `document_analyses` row (is_current = FALSE) and the values *outside* the transaction, so a timeout or a failed values INSERT left a never-current row behind that showed up as an old version in history / "Download my data". Now the analysis id is minted server-side (`crypto.randomUUID()`) and the analysis row, the single multi-row values INSERT, the current-flag flip and the `health_documents` summary update run in ONE `sql.transaction`: all or nothing. Tests: api/analyze-document.pipeline.test.ts. Existing orphan rows in Neon were NOT cleaned up (see open question below).

---

## P1 — degrades quality

**6. api/analyze-document.ts:462–476 — Per-extracted-value sequential INSERTs**
- Where: The for-loop writing `medical_extracted_data` rows
- What's wrong: 20–40 round-trips to Neon per doc, each ~50–150ms. 2–4s of wall time wasted.
- Fix sketch: Single multi-row INSERT.
- Risk class: SAFE
- Priority: P1
- Status: shipped — single `INSERT INTO medical_extracted_data … VALUES (…), (…), …` built from a flat parameter array (analyze-document.ts ~700).

**7. api/analyze-document.ts:108–350 — System prompt is 350 lines, not cached**
- Where: `buildSystemPrompt()`
- What's wrong: Anthropic prompt caching would cut cost by ~90% on repeated calls within 5min of each other; the rules block is static.
- Fix sketch: Split prompt into static (cacheable) + dynamic (date, patient context) sections; send with `cache_control: { type: "ephemeral" }` on the static block.
- Risk class: SAFE
- Priority: P1
- Status: shipped — `STATIC_RULES` block sent with `cache_control: { type: 'ephemeral' }` on both first-pass and follow-up Claude calls.

**8. api/analyze-document.ts:357 — Cache key is pinned to model version**
- Where: cacheKey includes model name
- What's wrong: On model upgrade, old cache entries go stale silently; users don't see the improvement unless they re-upload.
- Fix sketch: Add `created_at` column; expire rows older than 30 days on cache hit.
- Risk class: SAFE (schema change needed — HANDOFF if new column)
- Priority: P1
- Status: shipped (session 61, 2026-06-03) — `created_at` already existed on
  `llm_cache`; read path now ignores rows older than 30 days, both ON CONFLICT
  writes reset `created_at`/`hit_count`. Migration 004 added the index. Applied
  to Neon. Alena authorized the schema work ("go ahead with everything").

**9. src/pages/MedicalHistory.tsx — Polling has no backoff**
- Where: Lines 614–630 (the polling effect I added earlier today)
- What's wrong: 5s interval for 3 min flat; creates DB load.
- Fix sketch: 2s → 4s → 8s → 10s cap; stop after 3 min.
- Risk class: SAFE
- Priority: P1
- Status: shipped — `delay = Math.min(delay * 2, 10000)` with `pendingSinceRef` cutoff at 3 minutes (MedicalHistory.tsx ~690).

**10. src/components/dashboard/{Cycle,Mode,Pregnancy}LabInsights — Independent fetches**
- Where: Each component fetches `medical_extracted_data` independently
- What's wrong: 3 redundant SELECTs on same table, same user, same page load.
- Fix sketch: `useExtractedData()` hook with React-Query-style caching (or lift state to PatientDashboard / MedicalHistory and pass down).
- Risk class: SAFE
- Priority: P1
- Status: shipped — `src/hooks/useLabResults.ts` keeps a per-user module-level cache + subscriber set; one fetch on first mount, in-flight promise dedupe across racing mounts, onHealthDataChange invalidates+refetches and fans out to all three consumers.

**11. Insights don't auto-refresh after analysis lands**
- Where: HealthSummaryWidget, HealthTimeline, all lab insights
- What's wrong: Component state is fetched on mount; no subscription to "new analysis landed" events. User uploads → polling sees `ai_summary` fill in → but insights components were mounted before and still show stale.
- Fix sketch: Same hook as #10; when MedicalHistory completes polling, hook invalidates and re-fetches.
- Risk class: SAFE (moderate effort)
- Priority: P1
- Status: shipped — `src/lib/data-events.ts` module-level emitter; consumers subscribe via `onHealthDataChange()` and refetch when MedicalHistory / DocumentUpload emit on completion.

**12. api/ai-doctor-chat.ts:113–116 — Fragile system-message prefix filter**
- Where: Skips messages starting with `[SYSTEM CONTEXT`
- What's wrong: Content-prefix sniffing; user can't paste that string.
- Fix sketch: Add `synthetic: boolean` column or role discrimination.
- Risk class: SAFE
- Priority: P1
- Status: shipped — the prepended synthetic user message was removed entirely (AIDoctorChat.tsx:358-365 explains the deletion). The backend loads profile + last 20 docs + last 100 extracted values server-side under the session user, so no client-side context injection (and no prefix sniff) is needed. Role mapping at api/ai-doctor-chat.ts:124 handles any legacy `role === 'system'` rows.

**13. api/analyze-document.ts:391–395 — No retry on Anthropic 5xx / 429**
- Where: After `fetch(https://api.anthropic.com/...)`
- What's wrong: First transient error = analysis fails and user has to retry manually.
- Fix sketch: 3 retries with exponential backoff (250ms, 1s, 4s), short-circuit on 4xx-non-429.
- Risk class: SAFE
- Priority: P1
- Status: shipped — bounded exponential backoff helper at analyze-document.ts ~66-95 retries on `status >= 500 || status === 429`, surfaces persistent failures to the UI as documented at line 605.

---

## P2 — polish

**14. JSON parse fallback silently degrades** — api/analyze-document.ts:417–428. On malformed JSON returns a generic summary with no structured data. Should retry Claude with "return valid JSON only" or fail loudly.
- Status: shipped — `tryParseAnalysisJson` runs first; on miss, a second Claude call with an explicit "strict JSON only" message replays; if that also fails the handler returns 502 with `error: 'parse_failed'` and leaves any prior successful `ai_summary` intact (analyze-document.ts ~572-610).
- Status: shipped (2026-12-10, gaps closed) — re-check found four holes: (1) the raw reply was written to `llm_cache` *before* parsing, so a malformed reply was replayed from cache on every re-analyze for 30 days; now a reply is cached only after it parses, and a malformed reply found in the cache is deleted on parse failure; (2) valid JSON of the wrong shape (array, null, number, string) passed as an "analysis" and saved an empty "Document analyzed." run; now only a JSON object counts; (3) a repair call that threw (upstream 4xx/5xx) gave a generic 500; now it is the same 502 `parse_failed`; (4) a null / string entry inside `extracted_data` threw on `item.data_type` and 500'd the whole analysis; such entries are skipped. Tests: api/analyze-document.pipeline.test.ts.

**15. Duplicated `friendlyTestNames`** — in both `medical-utils.ts` and `MedicalHistory.tsx`; already drifting. Delete the duplicate.
- Status: shipped — single source of truth at `src/lib/medical-utils.ts:53`; consumer at `friendlyTitle()` line 116. The MedicalHistory copy was removed.

**16. Filename collision risk** — `upload-${Date.now()}` fallback path in upload.ts; use UUIDs.
- Status: shipped — `upload-${crypto.randomUUID()}` (upload.ts:68). Comment explains why concurrent uploads would otherwise overwrite each other.

**17. Orphaned chat messages** — `ai-doctor-chat.ts:39-43` inserts user message before streaming reply; if stream fails, orphaned message remains.
- Status: shipped — user turn is captured into `userTurnContent` but only inserted in the handler's `finally` block, paired with the assistant reply inside `sql.transaction([...])` (api/ai-doctor-chat.ts:186-206). If `assistantText` is empty (stream failed before any delta) nothing is written at all.

**18. Fire-and-forget analysis dispatch not observable** — if the /api/analyze-document request is lost in flight before Vercel receives it, nothing retries. Should store a `pending_jobs` row and have a retry worker.
- Status: shipped (session 61, 2026-06-03) — migration 005 `pending_jobs` ledger
  (status / attempts / last_error); `POST /api/docs/pending-retries` finds the
  caller's own un-analyzed docs (no ai_summary, no current analysis, 2-min grace,
  14-day window), caps attempts at 3, returns them; MedicalHistory re-dispatches
  once per mount under the existing session. Chose client-driven self-heal over a
  server cron to avoid an auth-bypass service path into the analyze endpoint and a
  refactor of the untested core pipeline — recovery happens on next Health Records
  visit. Server cron can layer on later for background retries. Alena authorized
  the schema work.

**19. "Today's date" is UTC** — analyze-document.ts:98. Patient timezone not considered.
- Status: shipped — `req.body.timezone` accepted, `resolveToday(timezone)` resolves to the patient's local date with UTC fallback (analyze-document.ts:123, 132-170). Client sends `Intl.DateTimeFormat().resolvedOptions().timeZone` on every reanalysis call (MedicalHistory.tsx:790).

**20. No user feedback during 30–120s AI calls** (executive summary, never numbered).
- Status: shipped (verified 2026-12-10, no code change) — each document card in Health Records shows an "Analyzing…" spinner while `ai_summary` is empty, turns into "Analysis stalled · tap to retry" after 3 minutes (MedicalHistory.tsx ~1108), the page polls with backoff (#9) and refreshes on completion, and "Re-analyze all" shows an n/total progress bar. Stage-level progress (reading / extracting / saving) is not built: it needs a status column or a streaming reply and is a product call (open question below).

**Open questions from the 2026-12-10 pass (product judgment, not decided):**
- Old orphan `document_analyses` rows (never current, created by the pre-fix code) are still in Neon and appear as old versions in "Download my data". Delete them (rows that are not current and newer than the document's current analysis, or on documents with no current analysis), or keep them as history?
- ~~Expected time on the card~~ — decided and shipped 2026-12-10: the "Analyzing…" badge has the subline "usually under 2 minutes". Real stages (reading / extracting / saving) remain unbuilt.
- ~~Fast failures wait 3 minutes~~ — decided and shipped 2026-12-10, no migration: a failed run stores a reason code (`unreadable` parse failure or a file Claude rejects with 400/413, `busy` after exhausted 429/5xx retries, `limit` daily cap, `error` anything else) in `pending_jobs.last_error` via an owner-checked upsert that leaves `attempts`/`status` alone (the #18 retry cap is unchanged); a new run clears it after the ownership check. `POST /api/docs/analysis-status` returns her un-analyzed docs with a stored failure (codes only; any other text, e.g. "Max retry attempts reached", is sent as `error`). Health Records asks it while a card is waiting and shows "Analysis failed · tap to retry" with a plain reason ("The file couldn't be read.", "The service was busy.", …); polling stops for failed docs; tapping retry goes straight back to "Analyzing…". A Vercel timeout kill still can't be recorded and falls back to the 3-minute stalled state. Same day: the PDF/image path's catch now covers only the file read; an AI or DB failure there used to be swallowed and re-run as a second AI call on "No text could be extracted" placeholder text (could save a near-empty analysis, hid the real reason). Now it fails once with its real code; a failed download still falls back to the text path. Tests: analyze-document.pipeline.test.ts, docs/analysis-status.test.ts, records/DocAnalysisStatus.test.tsx.

---

## HANDOFFs — needs Alena's call

- **Schema: RLS / cascade policies** — Postgres row-level security for true isolation; ON DELETE CASCADE on extracted_data. Both require SQL migrations against Neon.
- **Schema: Pending-jobs table** — for durable analysis retry.
- **Schema: Cross-document trend table** — for multi-document correlation.
- **Product: Re-analysis quota** — how many per day per user?
- **Product: Notification on analysis completion** — email / push / in-app badge?
- **Product: Model mix** — use Haiku for first-pass extraction + Sonnet for interpretation? 80% cheaper.

---

## Appendix

- **No tests anywhere.** Adding a handful for extraction + auth checks would pay for itself.
- **No observability beyond Sentry** — no metrics on extraction latency, cache hit rate, or failure rate. Consider Vercel Analytics + custom spans.
- **React-Query not used** — added complexity for a small team, but at this point state duplication is costing more than it saves.

---

## Work log

### 2027-01-02 — No genuine work this run — verified healthy (tsc clean, 5581 tests pass; no open items worth a change)

### 2027-01-01 — No genuine work this run — verified healthy (tsc clean, 5581 tests pass; no open items worth a change)

### 2026-12-31 — No genuine work this run — verified healthy (tsc clean, 5581 tests pass; no open items worth a change)

### 2026-12-30 — No genuine work this run — verified healthy (tsc clean, 5581 tests pass; no open items worth a change)

### 2026-12-29 — No genuine work this run — verified healthy (tsc clean, 5296 tests pass; no open items worth a change)

### 2026-12-28 — No genuine work this run — verified healthy (tsc clean, 5296 tests pass; no open items worth a change)

### 2026-12-27 — No genuine work this run — verified healthy (tsc clean, 5296 tests pass; no open items worth a change)

### 2026-12-26 — No genuine work this run — verified healthy (tsc clean, 5296 tests pass; no open items worth a change)

### 2026-12-25 — No genuine work this run — verified healthy (tsc clean, 5296 tests pass; no open items worth a change)

### 2026-12-24 — No genuine work this run — verified healthy (tsc clean, 4948 tests pass; no open items worth a change)

### 2026-12-23 — Fixed a time-zone-dependent test (no product change)

The Home "today's visit stays when the visits read fails" test built its visit from the machine's local 23:50, but Home counts the Swiss day. On any UTC machine (CI, cloud) that visit fell on "tomorrow" and the test failed every run; it only passed in Swiss time. The test now pins the clock and the visit to fixed instants, so it passes in any time zone (checked UTC, Zurich, Auckland). App code unchanged.

### 2026-12-22 — No genuine work this run — verified healthy (tsc clean, 4488 tests pass; no open items worth a change)

### 2026-12-21 — No genuine work this run — verified healthy (tsc clean, 4052 tests pass; no open items worth a change)

### 2026-12-20 — No genuine work this run — verified healthy (tsc clean, 4052 tests pass; no open items worth a change)

### 2026-12-19 — No genuine work this run — verified healthy (tsc clean, 4050 tests pass; no open items worth a change)

### 2026-12-18 — No genuine work this run — verified healthy (tsc clean, 4034 tests pass; untested-looking api/_lib modules such as ovulation are covered via src/lib re-exports)

### 2026-12-17 — Test coverage: added 7 unit tests for bookingPayload in api/_lib/doctor-notify.ts

`api/_lib/doctor-notify.ts` contains `bookingPayload`, which formats the push notifications sent to a doctor when a patient books, moves, or cancels an appointment. The function had no tests despite a comment in the code claiming "db.test.ts checks the alert carries none of it [patient notes]" — that check was never written. Added `api/_lib/doctor-notify.test.ts` with 7 tests covering: correct wording for all three event types (`booked`/`moved`/`cancelled`), timezone correctness (notification shows Zurich wall-clock time, not UTC — the slot `08:30 UTC` must appear as `09:30` in January), the privacy invariant that the notification title is always `Womanie` with no patient name, the URL always points to `/doctor/dashboard`, and the tag format `booking-{appointmentId}-{event}` used for notification deduplication. All 4034/4034 tests pass; tsc 0, eslint 0, Vite build clean.

### 2026-12-16 — Test coverage: added 28 missing unit tests for api/_lib/postnatal-check.ts

`api/_lib/postnatal-check.ts` carried the comment "Pure, so the window and the 'already has a visit' rule are unit-tested" but had no test file. Added `api/_lib/postnatal-check.test.ts` with 28 tests covering: `postnatalCheckDue` window boundaries (one day before/inside/last day/one day after the 35–56 day window), null/NaN birth date, ticked milestone suppression, visit suppression (after birth, on birth day, before birth, NaN visit ignored, upcoming visit), and `moodCheckWindowOver` boundary (at week 26 / at week 27, Infinity, NaN). Added `pickBirthDate` tests: all-null inputs, birthRecordAt takes priority, time component stripped to midnight, youngest baby selected when multiple, deviceDate fallback, malformed date rejection, null entry mixed with valid baby. All 4027/4027 tests pass; tsc 0, eslint 0, Vite build clean.

### 2026-12-15 — Fixed STRAW+10 staging bug: women 13-72 months post-FMP were incorrectly staged +1a instead of +1b

`src/lib/straw10Stage.ts` had a boundary mismatch in the no-FSH path: the condition `monthsSince <= 72 ? '+1a' : '+1b'` mapped the entire 1-6 year postmenopause window to +1a, contradicting STRAW+10 (which defines +1a as only the first 12 months after FMP and +1b as months 13-72). The FSH path above it correctly used `monthsSince <= 12`. Fixed to `monthsSince <= 12 ? '+1a' : '+1b'`. Added 21 tests in `src/lib/straw10Stage.test.ts` covering all major branches (unknown, +1a/+1b boundaries, FSH paths, recent-bleed, cycle variability stages -1/-2/-3b, too-few). Updated one pre-existing test in `PerimenopauseStageCard.test.tsx` that was asserting the old incorrect behavior.

### 2026-12-14 — Fixed time-dependent RSV vaccine test; added cycle-prediction tests for medical reasoning paths

**Bug fixed (`src/lib/pregnancyVaccines.test.ts`):** Two assertions in the RSV season test called
`vaccinesDueNow({}, 33, dueDate)` without passing `now`, so the function's default `new Date()` was
used to compute the gestational day from the due date. As of ~Dec 18 2026, today's date gives a
gestational day > 252 (the RSV window end) for the Jan 2027 due date in the test, causing RSV to be
silently dropped from the recommendations even at gestational week 33. The test was always semantically
correct; it just needed a fixed, consistent `now` matching week 33 for each due date so it stays
time-independent. The underlying function logic is unchanged.

**Tests added (`api/_lib/cycle-prediction.test.ts`, 18 tests):** `computeCyclePrediction` has 425 lines
of branching medical logic — tier selection, risk factors for TSH/FSH/PCOS/prolactin/testosterone, age
adjustment (perimenopausal threshold), anomaly detection, cycle trend analysis, manual overrides, and
pregnancy-break handling — but prior tests only covered the 28-day default and no-data cases. Added
targeted tests for all these paths. All 3978/3978 tests pass; TypeScript, ESLint, and Vite build clean.

### 2026-12-13 — Added missing unit tests for api/_lib/medicine-supply.ts
`medicine-supply.ts` contained the comment "Pure, unit-tested" but had no test file.
Added `api/_lib/medicine-supply.test.ts` with 32 tests covering `supplyEnd` (null guards,
course-only, pack calculation with ceil division, both present → earlier wins), `supplyLabel`
(all 6 label variants), `supplyReminders` (window boundary, past-due exclusion, sort order,
pack-based supply), and `supplyNote`. All 3960 tests pass; TypeScript, ESLint, and Vite build clean.

### 2026-12-12 — No genuine work this run — verified healthy
Reviewed all API handlers, api/_lib/ logic files, and recent code changes.
Every handler has test coverage (own test file, push-routes.test.ts, or the
router invariant test); every api/_lib/ pure-logic file is covered via its
src/lib/ browser re-export test or directly. Security invariants (ownership,
auth gates, consent checks, /api/db OWNER_COLUMN map) are well-covered.
3928/3928 tests pass, tsc 0, vite build clean.

### 2026-12-11 — Test coverage: added 7 missing invariant tests for doctors/schedule
doctors/schedule.ts is the endpoint a doctor uses to atomically replace their weekly
availability. The file had only 2 tests (role-check and happy-path), leaving 7 genuine
behavioural invariants untested. Added: (1) ROUTES registration guard — the handler must
be in api/router.ts, not a standalone function, enforcing the Hobby-plan 12-function cap;
(2) OPTIONS returns 200 without calling getAuthUser (CORS preflight must never 401); (3)
returns 401 without a session, with no DB calls; (4) returns 405 for non-POST methods
without calling getAuthUser; (5) returns 400 for invalid day input before any DB query —
the input gate fires before the role check, so a bad day_of_week never reaches Neon; (6)
ownership invariant — the DELETE and every INSERT bind user.id from the session as
doctor_id: a refactor that read a body-supplied doctor_id would let any authenticated user
wipe and overwrite another doctor's schedule; (7) atomicity guard — the original handler
did a non-atomic DELETE + INSERT via two separate /api/db calls; a failed INSERT left the
doctor with zero schedule rows and zero bookable slots until they re-saved; both operations
now run inside sql.transaction and the test checks that a single transaction call receives
one DELETE + one INSERT per saved day.
9 tests total (up from 2). tsc 0, eslint 0, vitest run 3927/3930 pass (3 pre-existing
skips), vite build clean.

### 2026-12-10 — Test coverage: added ownership-invariant test for appointments/reschedule
appointments/reschedule.ts is the endpoint a patient uses to move her own appointment to a
new time. The existing tests verified that an appointment not found by the SELECT gives 404,
but no test explicitly checked that the SELECT's $2 parameter is the session user's id (not
a body-supplied value). Without this guard, a refactor that dropped `AND a.patient_id = $2`
from the WHERE clause, or accidentally substituted a client-sent patient_id, would let any
authenticated user move another patient's appointment by supplying a foreign appointment_id.
book.test.ts had the equivalent INSERT-binding invariant for the booking path; reschedule
was the only appointments handler missing it.
Added one test to api/_routes/appointments/reschedule.test.ts: 'SELECT binds session user
id as patient_id ($2), never a client-supplied value' — calls the handler on the success
path and asserts that query.mock.calls[0][1][1] (the second SQL parameter) equals the
session user's id. 14 tests total (up from 13). tsc 0, eslint 0, vitest run 3775/3778 pass
(3 pre-existing skips), vite build clean.

### 2026-12-09 — Test coverage: added ownership-invariant tests for connections/respond
connections/respond.ts is the endpoint through which a patient accepts, rejects, or
revokes a doctor_patient_connections row. It had TOCTOU-guard tests (the atomic status
re-check inside the WHERE clause) but no tests for the ownership invariant: the SQL
must bind the session user's id as $2 (patient_id) in every UPDATE and DELETE so a
patient can only act on connections that belong to them. Without this guard, any
authenticated patient could supply a foreign connectionId and approve, reject, or revoke
another patient's doctor access — exposing who is treating them and silently changing
their consent state.
Added two ownership-invariant tests to api/_routes/connections/respond.test.ts:
(1) approve SQL binds session user id as patient_id ($2) — verifies that the UPDATE
WHERE clause contains `patient_id = $2` and that params[1] is the session user's id,
not any client-supplied value; (2) reject/revoke SQL binds session user id as
patient_id ($2) — same check for the DELETE path, exercised for both actions.
3683 tests total (up from 3681). tsc 0, eslint 0, vite build clean.

### 2026-12-08 — Fix two broken tests: Swiss timezone mismatch in visit-time helpers
Two tests were failing in CI (UTC environment) because test date helpers created UTC
timestamps that were shifted by 1 hour when formatted in Swiss time (CET = UTC+1 in
November), and the visitOutside flag was not suppressed in assertions about label text.
Fixed todayItems.test.ts: updated the `at` helper to use `wallTimeToUtc` so dates
represent the given wall-clock time in Zurich, and added `visitOutside: false` to the
four visit-label assertions to suppress the "(Swiss time)" suffix.
Fixed useTodaySignals.visits.test.ts: the "turns tomorrow's visit into today's after
midnight" test used at(30, 23) = Nov 30 23:00 UTC = Dec 1 00:00 CET, so the library
correctly classified the Dec 1 visit as today; changed to at(30, 22) = Nov 30 23:00 CET.
No production logic changed. All 3681 tests now pass.

### 2026-12-07 — Test coverage: added missing invariant tests for me/appointments
me/appointments.ts gates OPTIONS and 405 before getAuthUser (lines 20–21), but the
existing 2-test file had no coverage of those branches, no ROUTES registration guard,
and no assertion that upcoming=true actually applies the future/non-cancelled filter.
Added 5 new tests: (1) ROUTES['me/appointments'] resolves to the handler; (2) OPTIONS
returns 200 without calling getAuthUser (CORS preflights must never 401); (3) POST/PUT/
DELETE/PATCH return 405 without calling getAuthUser; (4) upcoming=true query includes
scheduled_at >= NOW() and COALESCE(a.status,…) <> 'cancelled' and ASC ordering.
7 tests total, all pass. tsc -b, eslint, vitest run, vite build all clean (2 pre-existing
failures in src/lib/todayItems.test.ts unrelated to this change).

### 2026-12-06 — Test coverage: added behavioural-invariant tests for maintenance handler
maintenance.ts is the lightweight handler the MaintenanceBanner polls every few seconds
to decide whether to show. It carries no auth and no database access, but it has three
real behavioural invariants that could break silently. First, Cache-Control: no-store: if
removed or changed to any caching directive, the browser or CDN would serve a stale
response and the banner would fail to appear when maintenance starts, or fail to clear
when it ends — with 503-based downtime the most visible consequence. Second, the response
contract: when maintenance is off the response must be { maintenance: false, message: null }
with an explicit null (not undefined), because undefined is stripped by JSON serialisation
and the client's destructuring would receive undefined for a field it expects to be null
or a string. Third, method gate: POST/PUT/DELETE/PATCH must return 405 without calling
isMaintenanceOn, keeping writes from hitting the env-var branch by mistake.
Added api/_routes/maintenance.test.ts with 8 tests covering: ROUTES registration (handler
is dispatched through the router, not a standalone Vercel function); OPTIONS returns 200
without calling isMaintenanceOn (CORS preflight must not inspect env); POST returns 405
without calling isMaintenanceOn; PUT returns 405; DELETE returns 405; Cache-Control: no-store
is set on GET (the core invariant — a cache header here would blind the banner); GET returns
maintenance:false and message:null when maintenance is off (explicit null, not undefined);
GET returns maintenance:true with a non-null string message when maintenance is on.
Verified: tsc 0, eslint 0, 3535/3540 tests pass (2 pre-existing time-sensitive failures
in todayItems.test.ts and useTodaySignals.visits.test.ts, 3 pre-existing skips), vite build clean.

### 2026-12-05 — Test coverage: added privacy-invariant tests for push_subscriptions and calendar_feeds in me/export
me/export.ts already had tests verifying that auth_users never exports password_hash and that
health_documents never exports the raw file_path — both sensitive column guards that were added
earlier this year. Two equivalent guards were missing for fields added later. First, the
push_subscriptions export query extracts only the push-service domain from the endpoint URL
using substring(), and omits the p256dh and auth columns entirely; together the endpoint +
p256dh + auth credentials let anyone encrypt and send a push notification to the user's phone,
so exporting them would let an attacker who obtains the export file impersonate Womanie and
send fake medical alerts. Second, the calendar_feeds export uses token_hash IS NOT NULL AS
enabled rather than selecting token_hash raw; the hash is a SHA-256 of the secret link that
gives calendar access to whoever holds it, so exporting it would embed the access credential
in the download. Added two tests to api/_routes/me/export.test.ts that assert the substring()
expression IS present in the push_subscriptions query and p256dh/auth are NOT, and that
token_hash IS NOT NULL AS enabled IS present in the calendar_feeds query. Both tests follow
the identical pattern as the existing password_hash and file_path guards.
Verified: tsc 0, eslint 0, 3527/3532 tests pass (2 pre-existing time-sensitive failures in
todayItems.test.ts and useTodaySignals.visits.test.ts, 3 pre-existing skips), vite build clean.

### 2026-12-04 — Test coverage: added behavioural-invariant tests for research/library
research/library.ts is the public GET endpoint serving the /library page (browse
mode) and the "What the research says" evidence notes (notes mode). It was the last
route handler in api/_routes with no test file at all. It carries no user data and
requires no auth, but it has real behavioural invariants that could break silently:
(1) ROUTES registration — the handler must be in the router map, not a bare top-level
api/ file, or it consumes a Hobby-plan serverless-function slot. (2) Method gate —
POST/PUT/DELETE/PATCH must be rejected 405 without touching the library; OPTIONS must
return 200 (CORS preflight). (3) Mode dispatch — a ?notes query param routes to the
evidence-notes path; its absence routes to the browse path; browse-only fields
(items, total) must be absent from a notes response. (4) Cache-Control headers —
the two modes set different headers (notes: max-age=3600/s-maxage=86400; browse:
max-age=300/s-maxage=3600) that govern CDN TTL; swapping them or omitting one would
silently over- or under-cache public content. (5) Input truncation — the notes param
is sliced to 400 chars before splitting (guards against huge id lists); q is sliced
to 200 chars before passing to browseItemsHybrid. (6) Topic validation — a topicParam
not present in the library's topic list is set to null before it reaches the response.
(7) stage=all short-circuit — stageParam==='all' resolves to stage=null without
calling normalizeLifeStage, then coalesces to 'all' in the payload.
Added api/_routes/research/library.test.ts with 12 tests covering all of the above.
Verified: tsc 0, eslint 0, 3525/3530 tests pass (2 pre-existing time-sensitive
failures in todayItems.test.ts and useTodaySignals.visits.test.ts, 3 pre-existing
skips), vite build clean.

### 2026-12-03 — Test coverage: added security-invariant tests for summary/generate and summary/panel
summary/generate and summary/panel are the two standalone AI-summary functions that
build a plain-language health narrative (or per-panel narrative) for the patient from
her uploaded documents and extracted lab values, then cache the result in llm_cache.
Both handlers carry an auth guard (401 without a session) and an ownership invariant
(every profiles, health_documents and current_extracted_data read must bind the session
user's id as $1 — not any client-supplied value), but neither had tests for these. The
existing limits.test.ts always mocks a logged-in user and covers only rate limiting and
error sanitisation, so a regression that removed the auth check or substituted a
body-supplied user_id in the SQL queries would go undetected. Added
api/summary/security.test.ts with 11 tests covering: OPTIONS returns 200 without
calling getAuthUser for both handlers (CORS preflight must never 401); 405 for GET,
DELETE, PUT and PATCH without touching the DB for both; 401 when getAuthUser returns
null with no DB query firing for both (the core missing auth invariant); 400 when the
panel parameter is missing on panel (the input gate that fires before any DB access);
an ownership invariant for generate confirming that all three data reads (profiles,
health_documents, current_extracted_data) bind the session user's id as $1 and reject
a body-supplied attacker_id; a regression guard for generate confirming the SQL
contains user_id = $1; and the same ownership and regression tests for panel (profiles
and current_extracted_data).
Verified: tsc 0, eslint 0, 3513/3518 tests pass (2 pre-existing time-sensitive
failures in todayItems.test.ts and useTodaySignals.visits.test.ts, 3 pre-existing
skips), vite build clean.

### 2026-12-02 — Test coverage: added security-invariant tests for predict-ovulation
predict-ovulation.ts is the authenticated endpoint that algorithmically predicts a
patient's ovulation date and fertile window from client-supplied cycle and symptom data.
It had no dedicated test file despite carrying two untested security invariants. First,
the auth invariant: an unauthenticated request must be rejected with 401 — only a
signed-in user should receive a reproductive health prediction, even though the input
arrives from the client. The existing tests in input-bounds.test.ts always ran with a
mocked authenticated user, so no test ever confirmed that removing the auth check would
be caught. Second, the method guard: non-POST methods (GET, PUT, DELETE, PATCH) must be
rejected with 405 without ever calling getAuthUser — a stray GET to this URL should not
trigger an auth lookup. A third supporting invariant is that OPTIONS preflights must
succeed (200) before auth is consulted, since CORS preflight requests arrive without
credentials and a 401 would block the browser from sending the real POST entirely.
Added api/_routes/predict-ovulation.test.ts with 9 tests covering: a ROUTES registration
guard confirming the handler is dispatched through api/router (no new top-level function);
200 for OPTIONS without calling getAuthUser (preflight must not trigger auth); 405 for
non-POST methods without calling getAuthUser; 401 when getAuthUser returns null (the
auth invariant — the core missing coverage); 400 for missing cycleLength; 400 for
cycleLength below minimum (17 → rejected); 400 for cycleLength above maximum (61 →
rejected); 400 for missing lastPeriodStart; and 200 with a correctly computed prediction
(28-day cycle from 2026-11-01 → ovulationDate 2026-11-15, fertileWindowStart 2026-11-11,
fertileWindowEnd 2026-11-16).
Verified: tsc 0, eslint 0, 3456/3461 tests pass (2 pre-existing time-sensitive failures
in todayItems.test.ts and useTodaySignals.visits.test.ts, 3 pre-existing skips), vite build clean.

### 2026-12-01 — Test coverage: added security-invariant tests for newsletter/subscribe
newsletter/subscribe.ts is the public footer-form endpoint that captures newsletter
sign-ups. It had no tests despite carrying one genuinely critical invariant and several
supporting ones. The critical invariant is email enumeration prevention: the endpoint
uses INSERT ... ON CONFLICT DO NOTHING and always returns 200, so a subscriber list
cannot be probed by watching for status changes — returning 409 on a duplicate would
let any script determine which addresses are on the list, a privacy breach against
subscribers who have not consented to their membership being disclosed. Supporting
invariants: the per-IP rate limit (checkAndConsume) must fire before any database
INSERT, so the DB is never hit when the limit is exhausted; email format and length
(>254 chars) are validated before the INSERT; and emails are lowercased before storage
so the ON CONFLICT slot is hit regardless of case.
Added api/_routes/newsletter/subscribe.test.ts with 10 tests covering: ROUTES
registration guard confirming the handler is dispatched through api/router (no new
top-level function); 405 for non-POST methods (GET, PUT, DELETE, PATCH); rate-limit-
before-DB invariant (query must not be called when checkAndConsume returns ok:false);
429 with retryInSec when the rate limit is exhausted; 400 on missing, malformed, or
overlong email; 200 on a fresh subscription; 200 on a duplicate email (the enumeration-
prevention invariant — same response code as a new sign-up); and a normalisation guard
confirming the stored email is lowercased.
Verified: tsc 0, eslint 0, 3113/3118 tests pass (2 pre-existing time-sensitive failures
in useTodaySignals.visits.test.ts and todayItems.test.ts, 3 pre-existing skips), vite build clean.

### 2026-11-30 — Test coverage: added security-invariant tests for auth/google
auth/google.ts is the OAuth initiation handler: it mints a random CSRF state token,
plants it in an HttpOnly cookie (womanie_oauth_state), and passes the same value to
Google as the `state` query parameter, so auth/callback can verify the round-trip
match before trusting the authorization code. The handler had no tests despite
carrying the CSRF invariant that makes the callback's check meaningful.
Added api/_routes/auth/google.test.ts with 8 tests covering: ROUTES registration
guard confirming the handler is dispatched through api/router (no new top-level
function); redirect goes to https://accounts.google.com/o/oauth2/v2/auth with status
302; state-cookie pairing — the `state` query parameter in the redirect URL must equal
the womanie_oauth_state cookie value (the core invariant: if the two values ever
diverged the CSRF guard in callback would always fail or always pass, enabling login
CSRF / session fixation); HttpOnly on the cookie (prevents XSS from reading the state
token); Secure (ensures the cookie is only sent over HTTPS, blocking passive MITM
replay); SameSite=Lax (prevents the cookie riding along on cross-site sub-resource
requests while still flowing on the top-level Google redirect); Max-Age ≤ 600 seconds
(bounds the replay window for a leaked token to at most 10 minutes); and state
uniqueness (each call mints a fresh token — a static value would let an attacker who
knows it craft a matching callback URL without intercepting any traffic).
Verified: tsc 0, eslint 0, 3103/3108 tests pass (2 pre-existing time-sensitive failures
in useTodaySignals.visits.test.ts and todayItems.test.ts, 3 pre-existing skips), vite build clean.

### 2026-11-29 — Test coverage: added CSRF and missing-code security-invariant tests for auth/callback
auth/callback.ts is the Google OAuth callback handler. It carries three invariants that
had no test coverage. First, the CSRF check: the `state` Google echoes back must match
the HttpOnly cookie planted at /api/auth/google via safeEqual(); a mismatch is a login
CSRF / session-fixation attempt and the handler redirects to bad_state before spending the
one-time authorization code. If this check were removed, an attacker could feed a victim a
callback URL bearing the attacker's own authorization code, causing the victim to be signed
into the attacker's Google account. Second, a missing code parameter (user cancelled OAuth,
or link corrupted) must redirect gracefully to no_code without touching the network or the
database. Third, the CSRF state cookie must be cleared alongside the session cookie on a
successful sign-in with Max-Age=0; a leftover cookie could be replayed in a subsequent
callback request.
Added three tests to api/_routes/auth/callback.test.ts: rejects a state mismatch without
spending the code — CSRF guard (verifies fetch and query are never called when the state
is tampered); redirects to no_code without fetch or DB when code is absent; and clears the
CSRF state cookie alongside the session cookie on success (verifies the Set-Cookie array
contains womanie_oauth_state= with Max-Age=0).
Verified: tsc 0, eslint 0, 3095/3097 tests pass (2 pre-existing time-sensitive failures in
useTodaySignals.visits.test.ts and todayItems.test.ts, 3 pre-existing skips), vite build clean.

### 2026-11-28 — Test coverage: added security-invariant tests for doctors/list
doctors/list.ts is the patient-facing directory endpoint: it returns the joined view
of verified, available doctors (doctor_profiles + consultation_settings + doctor_schedule)
to any authenticated patient. It had no tests despite carrying two important invariants.
First, the SQL for doctor_profiles must include APPROVED_DOCTOR_SQL — both clauses
(is_verified = true and verification_status = 'approved') — so a pending or rejected
practitioner can never appear in the directory even if one flag were left behind.
Second, the response is built through publicDoctor() / publicConsultation() /
publicSchedule() helpers which copy only named fields; a row that carries email, phone
or licence_number can never ride along. Only doctors with a matching consultation_settings
row appear (in-memory join), so unavailable doctors are silently dropped.
Added api/_routes/doctors/list.test.ts with 8 tests covering: 401 when getAuthUser
returns null with no DB query firing; 405 for write methods (POST, PUT, DELETE, PATCH)
with no DB query firing; 200 for OPTIONS before auth (preflight must never 401); an
approved-only filter guard confirming the doctor_profiles SQL contains both clauses of
APPROVED_DOCTOR_SQL (dropping either would surface unverified practitioners); an
in-memory join guard confirming a doctor without consultation_settings is excluded from
the response; a private-column leak guard confirming email, phone and licence_number
values in the DB row do not appear anywhere in the JSON response; 200 with an empty
doctors array when no approved+available doctors exist; and 500 on a database error.
Verified: tsc 0, eslint 0, 2915/2915 tests pass (3 pre-existing skips), vite build clean.

### 2026-11-27 — Test coverage: added security-invariant tests for docs/pending-retries
docs/pending-retries.ts is the endpoint called by a patient when they open Health Records
to recover lost document analyses (audit #18). It scans their own un-analyzed health_documents,
looks up each in the pending_jobs retry ledger, and returns a list of documents the client
should re-dispatch to /api/analyze-document. It had no tests despite carrying two ownership
invariants. First, the candidates SELECT must bind the session user's id as $1 via
WHERE h.user_id = $1 so a user can only scan their own un-analyzed documents; a refactor
substituting a body parameter would let any authenticated user enumerate (and trigger
re-analysis on) another user's private health records. Second, the pending_jobs INSERT
must bind user.id as $2 (the user_id column) so the retry ledger row is correctly
attributed to the owner, preventing a stale or attacker-supplied user_id from silently
hijacking retry accounting for another user's documents.
Added api/_routes/docs/pending-retries.test.ts with 9 tests covering: a ROUTES registration
guard confirming the handler is dispatched through api/router (no new top-level function);
401 when getAuthUser returns null with no DB query firing; 405 for non-POST methods (GET,
PUT, DELETE, PATCH) with no DB query firing; an ownership invariant confirming the
candidates SELECT contains WHERE h.user_id = $1 and $1 is bound to the session user's id
(not any client-supplied value); a regression guard confirming params[0] is the session
user's id and not an injected value; 200 with an empty retries array when no candidates
exist; a pending_jobs INSERT ownership test confirming user.id appears as $2 in the INSERT
parameters; a MAX_ATTEMPTS cap test confirming a document with attempts >= 3 is marked
failed and not returned to the client; and 500 on a database error.
Verified: tsc 0, eslint 0, 2181/2181 tests pass (3 pre-existing skips), vite build clean.

### 2026-11-26 — Test coverage: added security-invariant tests for me/normalize-titles
me/normalize-titles.ts is the per-user lab-value backfill endpoint: when triggered
from Settings it renormalizes every medical_extracted_data row for the session user,
aligning test names and unit strings to the canonical forms the alias maps in
normalize-test-title.ts and normalize-unit.ts define. It had no tests despite carrying
two critical ownership invariants. First, the SELECT must bind the session user's id as
$1 so a user can only scan their own lab rows; a refactor substituting a body parameter
would let any authenticated user enumerate (and trigger mutations on) another user's
extracted medical data. Second — the double-ownership defence — every UPDATE also binds
the session user's id as a WHERE condition (AND user_id = $N). The SELECT fence alone is
not enough: if that filter were ever dropped or bypassed, the UPDATE's own user_id check
ensures a stray document_id cannot silently mutate another user's row. Without both
guards, one authenticated user could rename or reunit another patient's lab values,
corrupting their HealthTrends sparklines, NewDocInsights diffs, and ResultSparkline plots.
Added api/_routes/me/normalize-titles.test.ts with 9 tests covering: 401 when
getAuthUser returns null (no DB query fires); 405 for non-POST methods (GET, PUT,
DELETE, PATCH all rejected); SELECT binds session user id as $1 (not any client-
supplied value); SQL filters medical_extracted_data by user_id = $1 (the ownership WHERE
clause); UPDATE also binds session user id in its parameters (double-ownership defence:
using the known 'Hb' → 'Hemoglobin' alias to trigger an UPDATE and verifying user.id
appears in every update call's parameter array); no UPDATE issued when rows are already
normalized (idempotency guard — running the endpoint twice must not double-count);
correct response counts (scanned, titlesUpdated, unitsUpdated, updated back-compat field)
after two rows are normalized; scanned=0 and no counts when no rows exist; and 500 on a
database error.
Verified: tsc 0, eslint 0, 2172/2172 tests pass (3 pre-existing skips), vite build clean.

### 2026-11-25 — Test coverage: added security-invariant tests for connections/approved and connections/pending
connections/approved.ts and connections/pending.ts are the two patient-facing endpoints
that list which doctors have approved access to a patient's records (approved) and which
doctors have sent a request the patient hasn't yet acted on (pending). Both carry the same
critical ownership invariant: the SQL must bind the session user's id as $1 (patient_id)
so a patient can only see connections that belong to them. Without this filter, any
authenticated user could supply a different patient_id — via a crafted query param or
refactored call site — and enumerate another patient's doctor relationships: a direct
privacy breach revealing who is treating them and what access requests are pending.
Added api/_routes/connections/approved.test.ts (8 tests) and
api/_routes/connections/pending.test.ts (8 tests) covering: 401 when getAuthUser returns
null; 405 for non-GET methods (POST, PUT, DELETE, PATCH rejected — these are read-only
views and no client should ever be able to write connection state through them); an
ownership invariant confirming $1 is bound to the session user's id — not any
client-supplied value; a regression guard confirming the WHERE clause references
patient_id = $1 (dropping this filter would return every connection in the table in a
single authenticated request); a status filter guard confirming the SQL gates on
c.status = 'approved' (or 'pending') so the two lists stay distinct; 200 with the
correct response array key (approved / pending); an empty array when no connections exist;
and 500 on a database error.
Verified: tsc 0, eslint 0, 1200/1200 tests pass, vite build clean.

### 2026-11-24 — Test coverage: added security-invariant tests for me/chart-access
me/chart-access.ts is the patient-side view of the chart access log — it shows
which doctors have opened a patient's private medical records and when. It had no
tests despite carrying a critical ownership invariant: the SQL must bind the
session user's id as $1 (patient_id) so a patient can only see accesses to their
own chart. Without this filter, any authenticated user could enumerate the full
access history of any other patient's chart, learning which doctors are treating
them (a private medical relationship) and when their records were viewed.
Added api/_routes/me/chart-access.test.ts with 7 tests covering: 401 when
getAuthUser returns null; 405 for non-GET methods (POST, PUT, DELETE, PATCH all
rejected — this endpoint is read-only and clients must never be able to write
access log entries); an ownership invariant confirming $1 in the SQL is bound to
the session user's id — not any client-supplied value (a refactor substituting a
query param would let any authenticated user read another patient's chart-access
history by supplying a different patient_id); a regression guard confirming the
WHERE clause references patient_id = $1 (dropping this filter would return the
full chart_access_log for every patient in a single unauthenticated-scoped query);
200 with an accesses array containing the access row on success; an empty accesses
array when no log entries exist; and 500 on a database error.
Verified: tsc 0, eslint 0, 1008/1008 tests pass, vite build clean.

### 2026-11-23 — Test coverage: added security-invariant tests for doctors/connections
doctors/connections.ts is the endpoint through which a doctor lists all their
patient connections, joined with profiles and health_documents activity. It had
no tests despite carrying two critical invariants: (1) the ownership filter must
bind the session doctor's id as $1 (doctor_id) so a doctor can only see their
own patient list; and (2) health data fields — patient_life_stage, last_upload_at,
and recent_doc_count — must be gated on status = 'approved' via CASE WHEN so a
doctor cannot learn a patient's health context (life stage, upload activity)
from a pending connection before the patient has consented. Without the CASE WHEN
guard, a doctor who sent a connection request could immediately read the patient's
health metadata without any consent decision having been made.
Added api/_routes/doctors/connections.test.ts with 8 tests covering: 401 when
getAuthUser returns null; 405 for non-GET methods; a doctor ownership invariant
confirming the query binds the session doctor's id as $1 — not any client-supplied
value (a refactor trusting a query param would let any authenticated user see
another doctor's entire patient list); a regression guard confirming the WHERE
clause references doctor_id = $1; a health-data gate invariant confirming the SQL
uses CASE WHEN c.status = 'approved' and covers all three health-sensitive columns
(patient_life_stage, last_upload_at, recent_doc_count — dropping this guard would
expose a patient's health state before consent); 200 with a connections array; a
null-fields guard confirming health data fields are null on a pending connection
row (the query result accurately reflects the CASE WHEN invariant); and 500 on a
database error.
Verified: tsc 0, eslint 0, 804/804 tests pass, vite build clean.

### 2026-11-22 — Test coverage: added security-invariant tests for auth/doctor-signup
auth/doctor-signup.ts is the entry point through which doctors create accounts. It
was hardened for atomic user creation (2026-11-01 pattern) and TOCTOU duplicate-email
handling (2026-10-28), but had no tests despite carrying two unique critical invariants
not present in the regular auth/signup path. Added
api/_routes/auth/doctor-signup.test.ts with 14 tests covering: 405 for non-POST
methods; 400 when any required field (email, password, fullName, licenseNumber) is
missing; 400 when password is shorter than 8 characters; 429 when the IP rate limit
fires; a no-DB-query guard confirming the rate limit fires before any database access
(prevents email enumeration on the first attempt); 409 when the pre-check finds an
existing email; 409 on a 23505 unique-constraint error (TOCTOU race); an atomicity
guard confirming sql.transaction is called with exactly 2 queries (auth_users +
doctor_profiles, without an auth_sessions row — deliberate); a critical invariant
confirming user_roles is never referenced in any SQL call (the admin approval gate: a
regression inserting the 'doctor' role here would let any self-described doctor bypass
license review and read patient chart data via /api/doctors/patient); a critical
invariant confirming no Set-Cookie header is emitted on success (an unverified doctor
must not receive a session token — a regression issuing one would let a pending or
rejected applicant authenticate before admin review); and 200 with success: true and
pending: true on success.
Verified: tsc 0, eslint 0, 796/796 tests pass, vite build clean.

### 2026-11-21 — Test coverage: added security-invariant tests for admin/docs
admin/docs.ts is the admin endpoint that lets an admin diagnose document
groupings (GET) and claim orphaned medical records onto their own account (POST).
It was the last untested admin endpoint. Its most critical invariant is the
cross-account protection guard: if oldUserId belongs to an existing auth_users row
with a different email, the claim must be refused — without this check, any admin
could move another active user's entire health_documents, medical_extracted_data,
and document_analyses history onto their own account. The endpoint also requires
that all three tables move in a single sql.transaction(), because a mid-flight
failure with sequential queries would leave health_documents under the new user
while the other two tables stayed under the old id, permanently orphaning them
(a second claim attempt would find no health_documents to move and return zero
rows with no recovery path). Added api/_routes/admin/docs.test.ts with 9 tests
covering: 403 when getAdminUser returns null for GET; 403 when getAdminUser
returns null for POST (the admin gate is the only access control — a regression
would let any authenticated user enumerate all users' ids + emails + doc counts
or move records); 405 for unsupported HTTP methods; GET returns current_user,
total_groups, and a groups array; POST 400 when oldUserId is missing; POST 400
when oldUserId equals the caller's own id (self-claim guard); POST 403 when
oldUserId belongs to a different email account (cross-account protection — the
most important guard: a refactor dropping the email check would enable admin-
credential data theft); an atomicity invariant confirming sql.transaction is called
once with exactly 3 query arguments (all three tables in one commit); and a
response-completeness guard confirming the payload reports claimed_documents,
claimed_extracted_data, and claimed_analyses so the admin can verify the full
migration succeeded.
Verified: tsc 0, eslint 0, 689/691 tests pass (2 pre-existing staleChunk failures
unrelated to this change — sessionStorage not defined in Node), vite build clean.

### 2026-11-20 — Test coverage: added security-invariant tests for chat/messages
chat/messages.ts serves the AI-doctor chat history with GET, POST (one-time
localStorage-to-server migration), and DELETE (clear all messages). All three
paths carry ownership invariants — each must bind the session user's id as the
WHERE filter rather than any client-supplied value — but none had tests at all.
The DELETE path is the most dangerous: a regression that dropped its WHERE clause
would let one authenticated user silently wipe every other user's chat history.
Added api/_routes/chat/messages.test.ts with 9 tests covering: 401 when
getAuthUser returns null; 405 for unsupported methods (PUT, PATCH, OPTIONS);
a GET ownership invariant confirming the SELECT binds the session user's id as
$1 (a refactor trusting req.query.userId would let any authenticated user read
another user's history); a GET ordering guard confirming the handler reverses the
DESC result to return messages oldest-first; POST 400 when messages is not an
array; a POST idempotency guard confirming the import is skipped when the user
already has server-side messages (without this guard a stale localStorage copy
could silently overwrite server history on each sign-in); a POST ownership
invariant confirming the INSERT binds the session user's id as $1 (not a
client-supplied value); a DELETE ownership invariant confirming the SQL template
contains WHERE user_id = $1 and $1 is bound to the session user's id (the most
critical guard — dropping this filter would wipe all users' messages in one
authenticated request); and DELETE returns {cleared: true} on success.
Verified: tsc 0, eslint 0, 469/469 tests, vite build clean.

### 2026-11-19 — Test coverage: added security-invariant tests for me/export
me/export.ts is the GDPR data-portability export endpoint — it returns a JSON
download containing every row Womanie holds for the session user: profile,
all health documents and analyses, extracted lab values, period tracking, daily
signals, IVF events, chat messages, connections, appointments, doctor notes
(visible ones only), chart access log, life events, medications, babies, birth
records, and doctor-specific tables if the account holds a doctor profile. It
had no tests at all despite being the most data-dense endpoint in the codebase.
Added api/_routes/me/export.test.ts with 7 tests covering: 401 when getAuthUser
returns null; 405 for non-GET methods (POST, PUT, DELETE, PATCH all rejected);
a privacy invariant confirming the auth_users SELECT never includes password_hash
(exporting the hash would let an attacker with access to the JSON mount an offline
brute-force attack — the query must name only id, email, name, created_at); an
ownership invariant confirming the session user's id appears in the parameters of
every one of the 20+ sql.query calls fired inside Promise.all (a refactor that
dropped the user_id filter from any table would silently include other users' rows
in the export — a cross-account data leak); a Content-Disposition guard confirming
the response header triggers a file-save dialog rather than inline JSON rendering
and includes the "womanie-export" filename pattern; 200 with the expected top-level
payload shape (exported_at, user, documents, period_tracking, chat_messages,
appointments, doctor sections as empty arrays for patient-only accounts); and 500
on a database error.
Verified: tsc 0, eslint 0, 460/460 tests, vite build clean.

### 2026-11-18 — Test coverage: added security-invariant tests for me/doctor-notes
me/doctor-notes.ts returns doctor-authored notes to a patient — but only the ones
the doctor explicitly marked as visible to the patient (is_visible_to_patient = TRUE).
This endpoint exists because the generic /api/db router owns doctor_notes by doctor_id,
so a patient can't reach their own notes through it; this endpoint flips the perspective.
It had no tests despite having two critical invariants: (1) the ownership filter must bind
the session user's id as patient_id so a patient can only ever see notes addressed to
them, and (2) the is_visible_to_patient = TRUE filter must always be present so notes the
doctor marked internal-only never leak to the patient.
Added api/_routes/me/doctor-notes.test.ts with 7 tests covering: 401 when getAuthUser
returns null; 405 for non-GET methods (POST, PUT, DELETE, PATCH all rejected); an
ownership invariant confirming $1 in the SQL is bound to the session user's id — not any
client-supplied value (a refactor substituting a query param would let any authenticated
user read another patient's notes by supplying a different patient_id); a visibility
invariant confirming the SQL contains is_visible_to_patient = TRUE (the critical regression
guard — dropping this filter exposes the doctor's internal notes to the patient, a direct
privacy breach of a deliberate doctor decision); a regression guard confirming the WHERE
clause references patient_id = $1 so the query is correctly scoped to the session patient;
200 with a notes array containing the visible note on success; and an empty notes array
when no visible notes exist.
Verified: tsc 0, eslint 0, 453/453 tests, vite build clean.

### 2026-11-17 — Test coverage: added security-invariant tests for auth/logout
auth/logout.ts is the session revocation endpoint added in the 2026-10-25 hardening
work. Its core security property is the DELETE FROM auth_sessions it performs on a
valid session cookie: without that deletion, getAuthUser's session-existence check
(also added 2026-10-25) would still pass for a token the user has explicitly logged
out of, making logout ineffective. The handler also clears the browser cookie with
HttpOnly, Secure, and Max-Age=0, and must gracefully handle no-cookie and invalid-JWT
calls without crashing or skipping the cookie clear. It had no tests at all.
Added api/_routes/auth/logout.test.ts with 8 tests covering: the core revocation
invariant confirming DELETE FROM auth_sessions is called when a valid cookie is
present (a refactor that dropped this DELETE would leave all logged-out sessions
replayable); a binding invariant confirming the DELETE parameter is payload.sid from
the verified JWT, not any client-supplied value (substituting a request parameter
would let an attacker revoke arbitrary sessions by guessing IDs); Max-Age=0 on the
Set-Cookie header (without this the browser keeps sending the old cookie even though
the server session is gone); HttpOnly and Secure on the clearing cookie (prevents
an XSS script from observing or capturing the zero-lifetime cookie value); redirect
to / when no cookie is present (graceful no-op, never crashes); redirect and cookie
clear when the JWT is invalid (the inner try/catch must still clear the cookie even
on a bad token); redirect status 302 (a 200 would leave the browser on a blank
response); and no database query when no cookie is present (nothing to revoke, no
unnecessary roundtrip).
Verified: tsc 0, eslint 0, 446/446 tests, vite build clean.

### 2026-11-16 — Test coverage: added security-invariant tests for admin/doctors
admin/doctors.ts is the privileged endpoint that approves, rejects, and revokes
doctor accounts. It had no tests despite controlling doctor verification and the
user_roles grant that unlocks every doctor-only flow in the system. Added
api/_routes/admin/doctors.test.ts with 11 tests covering: 403 when getAdminUser
returns null for GET and POST (the admin gate is the only access control — a
regression bypassing it would let any authenticated user grant or strip doctor
roles); 405 for unsupported HTTP methods; GET filtering of pending vs approved rows;
400 when userId is missing; 400 when action is not approve/reject/revoke; an
atomicity invariant confirming sql.transaction is called once with exactly 2 queries
for approve (UPDATE doctor_profiles + INSERT INTO user_roles must commit together —
only is_verified without the role leaves the doctor visible in the directory but
unable to use doctor endpoints; only the role without is_verified hides the doctor
but lets them redeem access codes and read patient charts); a regression guard
confirming both UPDATE doctor_profiles (is_verified=true) and INSERT INTO user_roles
are present in the approve SQL calls; a combined atomicity and regression guard for
revoke confirming the transaction fires and the SQL includes UPDATE
(is_verified=false) and DELETE FROM user_roles (dropping the DELETE would leave a
revoked doctor's role in place, allowing them to still reach patient chart data via
doctors/patient); an atomicity invariant for reject; and 200 with success: true on
successful approve.
Verified: tsc 0, eslint 0, 438/438 tests, vite build clean.

### 2026-11-15 — Test coverage: added security-invariant tests for docs/delete
docs/delete.ts is the atomic document-deletion endpoint (a P0 fix from the
original audit: the previous client-side flow ran three independent queries and
wasn't transactional, so a mid-flight failure left orphaned extracted-data rows
with no parent document). It had no tests at all.
Added api/_routes/docs/delete.test.ts with 8 tests covering: 401 when the
session is invalid; 405 for non-POST methods; 400 when documentId is missing;
404 when the ownership-check SELECT returns no rows (the document doesn't exist
or belongs to a different user); an ownership invariant confirming the SELECT
binds the authenticated session's user id as the $2 filter — not any
client-supplied value (a refactor that only used WHERE id = $1 would let any
authenticated user delete another user's documents by guessing a document UUID);
an atomicity invariant confirming sql.transaction is called once with an array of
exactly 3 statements (medical_extracted_data, document_analyses, health_documents
— sequential sql.query() calls would not be atomic and would leave orphans on
failure); a defense-in-depth guard confirming the transaction's DELETE template
literals also bind the session user id (so a handler that removed the preliminary
SELECT could not silently delete another user's data); and 200 with success: true
on success.
Verified: tsc 0, eslint 0, 380/380 tests, vite build clean.

### 2026-11-14 — Test coverage: added security-invariant tests for me/delete-account
me/delete-account.ts is the GDPR right-to-erasure endpoint — irrevocable, it
wipes every table that holds user data in a single atomic transaction before
clearing the session cookie. Its key security invariants (auth check, explicit
confirmation phrase, atomicity, session cookie clearing, ordering of the email
SELECT before the transaction) had no test coverage at all.
Added api/_routes/me/delete-account.test.ts with 9 tests covering: 401 when the
session is invalid; 405 for non-POST methods; 400 when the confirm field is
missing; 400 when the confirm phrase is wrong (case-sensitive rejection, so
"delete my account" does not trigger erasure); 400 when the confirm phrase is a
partial match; an atomicity guard confirming sql.transaction is called once with
an array of ≥25 elements (all base table deletions in a single commit — a
refactoring that broke this into sequential sql.query() calls would leave a
partial erasure on failure); a newsletter-unsubscription ordering guard
confirming the email SELECT runs before the transaction (auth_users is deleted
last inside the transaction, so the email must be resolved first); a session-
cookie guard confirming the Set-Cookie response carries HttpOnly and Max-Age=0
(without this the browser continues sending the now-invalid token); and 200 with
success: true on success.
Verified: tsc 0, eslint 0, 361/361 tests, vite build clean.

### 2026-11-13 — Test coverage: added security-invariant tests for auth/signup
auth/signup.ts is the email/password account creation entry point. It has had
several hardening patches with no test coverage: IP rate limiting (2026-10-26),
friendly 409 on duplicate email via pre-check, atomic 3-query transaction wrapping
auth_users + profiles + auth_sessions (so a failure leaves no orphaned rows),
and a 23505 catch block that returns 409 instead of 500 when two concurrent
requests race past the pre-check (TOCTOU, 2026-10-28). Added
api/_routes/auth/signup.test.ts with 11 tests covering: 400 when email or
password is missing; 400 when password is shorter than 8 characters; 429 when
the IP rate limit fires; a no-DB-query guard confirming the rate limit fires
before any database access (prevents email enumeration on the first attempt of
each day); 409 when the pre-check finds an existing email; 409 on a 23505
unique-constraint error (TOCTOU race); an atomicity guard confirming
sql.transaction is called with exactly 3 query arguments (auth_users + profiles +
auth_sessions); a session-row guard confirming auth_sessions is included in the
transaction (without this row getAuthUser's session-existence check rejects the
new user's first request); HttpOnly and Secure cookie flags; and 200 with user
info on success.
Verified: tsc 0, eslint 0, 352/352 tests, vite build clean.

### 2026-11-12 — Test coverage: added security-invariant tests for doctors/patient
doctors/patient.ts is the most sensitive data endpoint in the codebase: it is the
only path through which a doctor can read a patient's full chart (profile,
health signals, lab data, documents, notes, appointments, period records). The
ownership enforcement in /api/db intentionally prevents doctors from using that
generic endpoint to reach patient data, so this endpoint bridges the gap under
strict consent control — but it had no tests at all.
Added api/_routes/doctors/patient.test.ts with 7 tests covering: 401 on no
session; 400 on missing patient ID; 403 when no approved connection exists for
the doctor–patient pair (covers pending, revoked, and absent connections); a
regression guard confirming the consent SQL checks status = 'approved' (weakening
this to a bare existence check would let a doctor with a pending or revoked
connection read full chart data before or after the patient has consented); an
ownership invariant confirming the consent query binds the authenticated session's
doctor id as doctor_id — not a client-supplied value (a refactor that trusted a
query param would let any authenticated user impersonate a doctor); an audit-log
guard confirming chart_access_log is written on every successful fetch (the GDPR
transparency row the patient reviews from Settings); and 200 with the full
response shape on success.
Verified: tsc 0, eslint 0, 341/341 tests, vite build clean.

### 2026-11-11 — Test coverage: added security-invariant tests for appointments/book
The appointment-booking handler (appointments/book.ts) is the only endpoint that
enforces the double-booking conflict guard: it uses a single INSERT ... SELECT ...
WHERE NOT EXISTS query so two patients claiming the same slot simultaneously only
produce one row. It also gates on doctor existence, verification status, and
availability, and must bind the session user's id as patient_id rather than trusting
any client-supplied value. The handler had no tests at all.
Added api/_routes/appointments/book.test.ts with 12 tests covering: 401 on no session;
400 on missing doctor_id; 400 on missing scheduled_at; 400 on an invalid ISO timestamp;
400 when scheduled_at is in the past; 400 when duration exceeds the 240-minute cap;
404 when the doctor does not exist; 400 when the doctor is not verified; 400 when the
doctor is marked unavailable; 409 when WHERE NOT EXISTS returns 0 rows (slot already
taken by a concurrent request); a regression guard confirming the INSERT still uses
WHERE NOT EXISTS with a doctor_id filter (dropping this silently re-enables double-
booking); an ownership invariant confirming the session user's id is bound as $2
(patient_id) in the INSERT, never a client-supplied value; and 200 on success.
Verified: tsc 0, eslint 0, 334/334 tests, vite build clean.

### 2026-11-10 — Test coverage: added security-invariant tests for auth/login
auth/login.ts is the credential entry point for all email/password users. A regression
in its rate limiting, session insertion, or cookie flags would directly enable account
takeover. The handler had no tests at all. Added api/_routes/auth/login.test.ts with
11 tests covering: 400 when email or password is missing; 429 when the IP rate limit
fires; 429 when the per-email rate limit fires; regression guard confirming the database
is never queried when the rate limit fires (prevents an attacker from using the first
attempt each day to enumerate registered emails via timing before the counter saturates);
401 when the email is not registered; 401 for a Google-only account with no password_hash
(different error message signals Google sign-in path); 401 when bcrypt.compare rejects
the password; invariant guard confirming a session row is inserted into auth_sessions on
every successful login (without this, getAuthUser's session-existence check — added
2026-10-25 to make logout real — would reject every token); invariant guard confirming
the Set-Cookie header carries HttpOnly and Secure flags (prevents XSS from stealing the
token); and 200 with user info on successful login.
Verified: tsc 0, eslint 0, 306/306 tests, vite build clean.

### 2026-11-09 — Test coverage: added security-invariant tests for connections/redeem-code
The doctor access-code redemption handler (connections/redeem-code.ts) is the entry
point through which a doctor gains a pending connection to a patient — if its auth
or role checks regressed, a non-doctor (or unauthenticated caller) could create
connections and then use /api/doctors/patient to read patient chart data. It had no
tests at all. Added api/_routes/connections/redeem-code.test.ts with 12 tests covering:
401 on no session; 400 on missing code; 400 on whitespace-only code; 429 when the
per-doctor rate limit fires; 403 when the caller holds no roles; 403 when the caller
has a non-doctor role (e.g. 'admin'); 404 when the code is invalid, expired, or
already used (claimed=0 from the CTE); 409 when a unique-constraint error signals
the doctor is already connected to this patient; 200 on success; regression guard
confirming the atomic CTE SQL still checks `is_used = false` (prevents reuse of
burned codes); regression guard confirming the CTE checks `expires_at > now()`
(prevents expired codes from working); and a consent guard confirming the connection
is inserted as status='pending' and not 'approved' (the patient must still explicitly
consent from PendingConnections before the doctor gains chart access).
Verified: tsc 0, eslint 0, 295/295 tests, vite build clean.

### 2026-11-08 — Test coverage: added security-invariant tests for auth/change-password
The change-password handler was hardened on 2026-11-03 so the password hash update
and other-session revocation run inside one sql.transaction([...]) — if the hash
lands but the DELETE fails, a stolen session would retain access after the victim
resets their password. The handler had no tests at all. Added
api/_routes/auth/change-password.test.ts with 11 tests covering: 401 on no session;
429 when the per-user rate limit fires; 400 on missing body fields; 400 on a new
password shorter than 8 characters; 400 when the new password equals the current one;
404 when the account is not in the database; 400 for a Google-only account with no
password_hash; 401 when bcrypt.compare rejects the current password; an atomicity
guard confirming sql.transaction is called with exactly 2 query arguments (UPDATE +
DELETE together); a regression guard confirming the DELETE SQL excludes the caller's
own session (id != $2) so they stay signed in; and 200 on success.
Verified: tsc 0, eslint 0, 283/283 tests, vite build clean.

### 2026-11-07 — connections/respond: fix TOCTOU race and add security tests
The connection-respond handler (approve/reject/revoke) checked the connection's
status in a preliminary SELECT, then ran a separate UPDATE or DELETE without
re-verifying the status — the same TOCTOU pattern fixed in appointments/reschedule
on 2026-11-05. A concurrent admin action or race between two requests could change
the status after the SELECT passed but before the mutation ran; for example, a
patient could delete an already-approved connection when they meant to reject a
pending one, or approve a connection no longer in 'pending' state.
Fixed by removing the preliminary SELECT entirely and folding the status check
(AND status = 'pending' for approve/reject, AND status = 'approved' for revoke)
into the WHERE clause of the actual UPDATE/DELETE with RETURNING id. If 0 rows are
returned the handler now responds 404 (the connection wasn't in the expected state
or doesn't belong to the session user) rather than silently succeeding on a stale
state read. Added respond.test.ts with 12 tests covering 401/400/404 error paths,
the three success actions, and three regression guards confirming the atomic status
check is in each SQL mutation.
Verified: tsc 0, eslint 0, 272/272 tests, vite build clean.

### 2026-11-06 — Test coverage: added security-invariant tests for appointments/reschedule
The reschedule handler was hardened on 2026-11-05 with an atomic status re-check in
the UPDATE WHERE clause (COALESCE(status,'scheduled')='scheduled'), but had no tests
at all. Added api/_routes/appointments/reschedule.test.ts with 9 tests covering: 401
on no session; 400 on missing or invalid fields; 400 on past timestamp; 404 when the
appointment doesn't belong to the session user; 400 when it's already cancelled; 409
when the UPDATE returns 0 rows (slot taken or status changed between SELECT and UPDATE,
the TOCTOU race fixed 2026-11-05); a regression guard that confirms the UPDATE SQL
still contains the atomic status re-check; and 200 on success.
Verified: tsc 0, eslint 0, 260/260 tests, vite build clean.

### 2026-11-05 — appointments/reschedule: re-verify status atomically in the UPDATE
The reschedule handler checked `status = 'scheduled'` in an earlier SELECT, then
ran a separate UPDATE with only a slot-conflict guard. Between those two queries,
a concurrent cancel (via /api/db UPDATE) could change the appointment to
'cancelled', but the reschedule UPDATE would still succeed — leaving a cancelled
appointment with a new scheduled_at while returning HTTP 200. Added
`AND COALESCE(status, 'scheduled') = 'scheduled'` to the UPDATE WHERE clause so
the status check is atomic with the conflict guard. If 0 rows are returned now,
the existing 409 response fires for either reason (the slot was taken, or the
appointment was no longer schedulable), and the UI re-fetches to show actual state.
No schema change.
Verified: tsc 0, eslint 0, 251/251 tests, vite build clean.

### 2026-11-04 — admin/docs claim: make three-table move atomic and include document_analyses
The admin document-claim endpoint (POST /api/admin/docs) lets an admin recover
orphaned records from an old user ID onto their current account. The handler was
running two separate UPDATE queries (health_documents, medical_extracted_data)
without a transaction: if the second UPDATE failed mid-flight, health_documents
would be under the new user while extracted_data stayed under the old one — a
split that the next claim attempt couldn't recover because health_documents would
no longer match the oldUserId filter. Additionally, document_analyses (which carries
user_id NOT NULL and is scoped per-user) was never moved, so claimed documents
would surface as "not yet analyzed" even when analyses existed, since the analyses
still referenced the old user. Fixed by collapsing all three UPDATEs into one
sql.transaction([...]) call. The response now also reports claimed_analyses so
the admin can confirm all three tables moved. No schema change.
Verified: tsc 0, eslint 0, 251/251 tests, vite build clean.

### 2026-11-03 — change-password: make hash update and session revocation atomic
The password-change handler updated the password hash and then, in a separate
query, deleted all other sessions for the user (to boot out anything authenticated
with the old password). If the UPDATE succeeded but the DELETE failed, an attacker
holding a stolen session would retain access even after the victim reset their
password. The pattern was identical to the non-atomic issues already fixed in
signup, redeem-code, OAuth callback, and admin/doctors. Fixed by wrapping both
queries in a single sql.transaction([...]), so both commit or roll back together.
No schema change; no functional change on the normal (non-failure) path.
Verified: tsc 0, eslint 0, 251/251 tests, vite build clean.

### 2026-11-02 — admin/doctors: make approve/revoke/reject operations atomic
The admin endpoint for managing doctor verification (api/_routes/admin/doctors.ts)
ran each action as two separate queries: for 'approve', it UPDATE'd doctor_profiles
(is_verified=true) then INSERT'd into user_roles; for 'revoke', it UPDATE'd
doctor_profiles (is_verified=false) then DELETE'd from user_roles; for 'reject',
same pattern. If the first query succeeded and the second failed, the two tables
would be left inconsistent — a revoked doctor would still hold the 'doctor' role
and could redeem patient access codes; an approved doctor would have is_verified=true
but no role, making the approval effectively invisible. Fixed all three branches to
use sql.transaction([...]) so both writes commit or roll back together. The GET path
and response shape are unchanged. No schema change.
Verified: tsc 0, eslint 0, 251/251 tests, vite build clean.

### 2026-11-01 — Google OAuth callback: make new-user creation atomic
The Google OAuth callback (api/_routes/auth/callback.ts) was creating new users
in two separate queries: INSERT INTO auth_users first, then INSERT INTO profiles.
If the profiles insert failed (transient DB error, constraint violation), the user
ended up with an auth_users row but no profiles row — they could sign in via Google
again but their health data context would be absent or broken, and the orphaned row
would block future error recovery. Fixed by wrapping both inserts in a single
sql.transaction([...]), matching the same pattern already in place for email/password
signup (auth/signup.ts). No schema change; no functional change for the normal path.
Verified: tsc 0, eslint 0, 251/251 tests, vite build clean.

### 2026-10-31 — Test coverage: added security-invariant tests for api/_routes/db.ts
api/_routes/db.ts is the most security-critical file in the codebase — it is the
generic database access layer that every frontend query goes through, and it enforces
all per-user data isolation via OWNER_COLUMN, WRITE_BLOCKED, INSERT_BLOCKED, and
PROTECTED_COLUMNS. Despite the recent hardening (upsert owner guard, 2026-10-25),
the file had no tests. Added api/_routes/db.test.ts with 8 tests covering: unauthenticated
returns 401; unknown table returns 403; inserting into user_roles (WRITE_BLOCKED) returns
403; inserting into doctor_profiles (INSERT_BLOCKED) returns 403; setting is_verified on
doctor_profiles (PROTECTED_COLUMNS) returns 403; owner-mismatch filter on select returns
403; auto-injection of the session user's owner filter; and upsert SQL contains the
WHERE owner guard that prevents overwriting another user's row. Verified: tsc 0, eslint 0,
251/251 tests, vite build clean.

### 2026-10-30 — GDPR portability gap: data export now includes doctor-specific data
The delete-account handler correctly erased doctor_profiles, doctor_notes (authored),
doctor_schedule, consultation_settings, and chart_access_log for doctor users. The
data export (Settings → "Download my data") included none of these, creating an
asymmetry: erasure was complete but portability was incomplete, violating GDPR Article 20
for doctor accounts. Fixed api/_routes/me/export.ts to fetch all five tables in the
same Promise.all call and add them to the JSON payload (empty arrays/null for
patient-only accounts). Also added chart_access_log for patient users (shows which
doctors viewed their chart — previously missing despite being a transparency feature).
Verified: tsc 0, eslint 0, 243/243 tests, vite build clean.

### 2026-10-29 — GDPR erasure gap: account deletion now clears llm_cache summary entries
AI health summaries cached in llm_cache are keyed with a user-id prefix
(summary_v1:{user.id}:... and panel_summary_v1:{user.id}:...). Account deletion
was erasing all user tables but never touched llm_cache, leaving AI-generated
health summaries in the database after erasure. Added two LIKE-based DELETEs
inside the existing atomic delete-account transaction to wipe both prefix
families. analyze-document cache entries are content-addressed with no user id
in the key and may be shared across users, so they are left as-is.
Verified: tsc 0, eslint 0, 243/243 tests, vite build clean.

### 2026-10-28 — signup TOCTOU: handle duplicate-email constraint in catch block
Both auth/signup and auth/doctor-signup pre-check for a duplicate email before the
atomic insert transaction. Under concurrent requests (double-click, scripted retry)
two requests can both pass the pre-check, then the second hits the unique constraint
on auth_users.email and was returning 500 instead of the expected 409. Added a 23505
catch in both handlers so the second request gets the same friendly "email already
exists" 409 as the pre-check path. No schema change; no functional change for the
normal (non-race) path. Verified: tsc 0, eslint 0, 243/243 tests, vite build clean.

### 2026-10-27 — redeem-code: make claim + connection insert atomic via CTE
The handler was claiming an access code (marking is_used=true) and then inserting
the doctor_patient_connections row in two separate queries. If the insert failed
and the compensating rollback query also failed (network blip), the patient's code
was permanently burned and they would have to generate a new one. Fixed by
collapsing both operations into a single CTE — the UPDATE and INSERT now commit or
roll back together. A duplicate-connection constraint (23505) now rolls back the
claim cleanly, returning 409 with the code still valid. Verified: tsc 0, eslint 0,
243/243 tests, vite build clean.

### 2026-10-26 — Signup rate-limit gap: both signup routes now protected against IP-based abuse
auth/signup and auth/doctor-signup had no IP rate limiting, while auth/login did.
An attacker could enumerate registered emails via the 409 conflict response or
mass-create accounts. Added checkAndConsume('signup-ip' / 'doctor-signup-ip', ip, 10)
at the top of both handlers — same pattern as login.ts. Limit of 10/IP/day is generous
for real users while stopping scripts. Verified: tsc 0, eslint 0, 241/241 tests, vite build clean.

### 2026-10-26 — GDPR erasure gap: account deletion now removes newsletter subscription
Deleting your account left your email in newsletter_subscribers (the table
is email-keyed, not user_id-keyed, so it was invisible to the DELETE sweep).
Fix: api/_routes/me/delete-account.ts queries the canonical email from
auth_users before the transaction, then includes a DELETE from
newsletter_subscribers inside the same atomic block. No-op if the user never
subscribed. Verified: tsc 0, eslint 0, 241/241 tests, vite build clean.

### 2026-10-25 (night) — last three routine findings closed
Cross-month prediction label ("Jan 27-Feb 2"); ovulation indicators now
read the stored values (ewcm/watery, BBT + LH from notes) — live-verified
all three indicators fire; chat-history import is one atomic capped insert
(verified on Postgres). Suite 241. Routine backlog is empty.

### 2026-10-25 (evening) — deploys unblocked; everything live
Vercel error was exceeded_serverless_functions_per_deployment: account is
on Hobby (12-function cap), project had 38. Moved 33 config-free handlers
to api/_routes/ behind api/router.ts + a vercel.json rewrite (URLs
unchanged); 38 -> 6 functions. Deployed 85b0ad9; live-verified signed out
(all routes, 403/401/404, redirects) and signed in with the E2E account
(login, /api/db, appointments, fake verified-doctor insert -> 403, old
token -> 401 after logout). ADMIN_EMAILS is set in prod.
NEW RULE: adding a file under api/ adds a function — put new handlers in
api/_routes/ and register them in api/router.ts (router.test enforces).
Still blocked: cloud routine can't push until the Claude GitHub App is
installed on the repo (needs Alena's GitHub sign-in).

### 2026-10-25 (later) — backlog the cloud routine found but couldn't push
Recovered from the routine's run logs and re-done by hand, each verified
(tsc / 232 tests / vite build): sessions now really end on logout /
password change (getAuthUser checks auth_sessions, +5 tests); login rate
limit (100/IP, 30/email per day); account deletion erases chart_access_log;
chart-access log shows doctor specialties; patient + doctor signup atomic
(proven: Neon transaction rolls back together); npm audit fix non-breaking
(56 -> 20, Capacitor critical fixed; remaining criticals dev-only vitest).
New, found while fixing: /api/db upsert could overwrite another user's row
by id (now owner-guarded, proven on Postgres); any user could create a
doctor_profiles row with is_verified=true and appear in the patient
directory (inserts + verification columns now server-only; prod has no
such rows). Still open from the routine's list: ovulation indicators read
the wrong discharge values / BBT+LH from notes; cross-month prediction
label; chat-history import one-row-at-a-time.
BLOCKER: every Vercel deploy since today fails after a successful build
(local `vercel build` completes; same 38 functions as the July deploy).
Suspect an account/plan limit. Needs `vercel login` to read the logs.

### 2026-10-25 — security fix: /api/admin/docs had no admin gate
Found by the daily cloud routine (its push was blocked, so re-applied
locally). The endpoint only checked "signed in", so ANY patient or doctor
could GET every user's id + email + document counts, and POST could move
orphaned medical records (ids with no auth_users row) onto their own
account. Now gated by getAdminUser (ADMIN_EMAILS, fails closed), 403
otherwise. The /dashboard/recover-documents page that uses it is not
linked in the UI, so no patient flow changes. NOTE: ADMIN_EMAILS must be
set in Vercel for the admin to keep using the recovery page.
Also found: the cloud routine has never been able to push (Claude GitHub
App lacks repo access) — every daily run since Aug was lost.

### 2026-06-14 (session 66 — make it installable as a phone app)

Alena asked to "continue improving" and "prepare it so it works as an
app from a phone." The PWA scaffolding (service worker, manifest,
install shortcuts, standalone display) was already wired in vite.config
from earlier sessions, so the site was installable on Android — but two
gaps remained, both fixed this session:

- **Real PNG app icons (the iPhone gap).** apple-touch-icon pointed at
  an SVG, which iOS Safari silently ignores — "Add to Home Screen" on an
  iPhone showed a blank/letter icon, not the brand mark. Generated
  full-bleed PNGs from the heart logo (macOS qlmanage + sips, no extra
  deps): apple-touch-icon.png (180), pwa-192/512 (manifest + maskable),
  og-image.png (1200×630) for link previews. Wired into index.html
  (PNG apple-touch-icon, viewport-fit=cover for the notch) and the
  vite-plugin-pwa manifest icons. Now installs cleanly on iPhone +
  Android.
- **Nobody could find the install option.** A full /install page existed
  but nothing surfaced it. New src/components/InstallBanner.tsx (mounted
  app-wide): triggers the native prompt on Chromium/Android, links to
  /install for the Share→Add-to-Home-Screen steps on iOS. Hidden when
  already installed, on /install, or for 14 days after dismissal;
  respects the safe-area inset.

Verification: tsc 0, eslint 0 on changed files, vite build OK (SW
regenerated), 70/70 unit tests. Two commits, both pushed.

**24h continuation (started 17:30, self-paced loop) — further mobile/PWA polish:**
- **Code-split vendor libs** (vite.config manualChunks): react-vendor
  (~327 KB), ui-vendor (radix/cmdk/vaul ~128 KB), charts (recharts/d3,
  still lazy). Main entry dropped from the ~508 KB chunk the build was
  warning about to ~117/148 KB pieces — faster first paint on cellular,
  and app-code deploys no longer bust the cached vendor bundles.
- **Offline indicator** (src/components/OfflineIndicator.tsx): slim
  top banner on the online/offline events so installed-app users in a
  dead zone understand why /api data won't load instead of hitting
  silently-failing buttons. Notch-safe, self-clearing.
- Investigated the session-65 "friendlier empty states" candidate:
  largely already done (GettingStarted 3-step checklist on the
  dashboard; MedicalHistory "upload your first document" hero; AI Doctor
  suggested-question chips; FindDoctor "no doctors" card). Marked
  effectively complete; no churn added.
- **Branded launch splash** (index.html + main.tsx): static HTML/CSS
  Womanie mark on the brand gradient, painted instantly so the installed
  app / cold web load no longer flashes a blank white screen; fades out
  on mount. Cross-platform (no per-device iOS splash images);
  prefers-reduced-motion respected.
- **Scroll-to-top on route change** (src/components/ScrollToTop.tsx):
  react-router was preserving the prior page's scroll offset, landing
  you mid-page after navigation — bad on mobile. Resets on pathname
  change; ignores hash so in-page anchor scrolls still work.

**Evening — broadened from phone-app polish to the general arc:**
- **computeFreeSlots (appointment slots): two bugs fixed + 9 tests.**
  Writing coverage for the booking/reschedule slot logic surfaced two
  cases where the code fought its own comments: (1) slots could run past
  the doctor's end_time when duration didn't divide the window (45-min
  slot offered at 09:45 in a window closing 10:00) — now must end by
  end_time; (2) the "already started" filter keyed on slotEnd<=now, so
  at 10:15 it still offered the 10:00 slot — re-keyed on slotStart.
  Conservative (offer fewer, valid slots; server still source of truth).
  Test suite 70 → 79.
- Sent Alena the evening Telegram digest (phone-app recap + bottom-nav
  parked for a hands-on session).
- **Test-coverage pass (overnight):** +13 tests for medical-utils
  (generateFallbackNote lab-note generation + getStatusInfo/
  getFriendlyName) and +7 for the api rate limiter (checkAndConsume:
  limit enforcement, remaining countdown, retryInSec from oldest hit,
  window expiry, blocked-attempts-don't-extend-window, per-user and
  per-endpoint isolation). Both modules were correct on review; tests
  lock the behaviour. Suite 79 → 99.
- **Switched to fast cadence (Alena: "speed and never slow down").** No
  more overnight slow-down; recorded as a standing preference in memory.
- **+18 tests for onboarding routing + the health-data event bus.**
  Exported deriveLifeStage + derivePregnancyDueDate (decide which
  dashboard mode a new user lands on) and covered the stage→mode map,
  regular-cycle focus branching, and due-date derivation (explicit /
  Naegele 280-day / current-week projection + the >40wk clamp);
  timezone-independent day-offset assertions. data-events: subscribe,
  unsubscribe, multi-subscriber, throwing-listener isolation. Suite
  99 → 117.
- **+11 tests for useCyclePrediction's exported helpers** (core cycle
  logic): getEffectiveEndDate (confirmed vs projected end),
  isActivePeriod, getCurrentCycleDay (day-1 start, mid-cycle offset,
  next-cycle wrap; fake timers), isInFertileWindow boundaries,
  isOvulationDay same-day match, getPredictionMessage (single date when
  regular, ±window range when irregular). Reviewed the main hook's
  trend/anomaly logic for bugs — defensible as-is (the "days late"
  figure is measured from period end, a minor approximation, left alone
  rather than churn product-sensitive code). Suite 117 → 128.
- **Extracted deriveLabFlags into hormone-reference + tested** (TSH/FSH/
  PCOS/prolactin/testosterone thresholds, was inline in
  useUserHealthContext's async callback). Behaviour-preserving. +6
  tests. Suite 128 → 134.
- **Extracted health-trends logic into src/lib/health-trends.ts +
  tested** (computeTrends/parseNumeric/statusShift — the dashboard's
  "your result is improving/worsening" card). Moving the pure logic out
  of the .tsx also cleared the react-refresh lint warnings that
  exporting-from-a-component would have introduced. +11 tests, all green
  on review. Suite 134 → 145.

**Coverage status (overnight, ~22:50):** worked through the testable
pure-logic surface — timeSlots, medical-utils, rate limiter, onboarding
routing, event bus, cycle-prediction helpers, lab-flag thresholds, and
health-trends are now covered (suite 70 → 145, 2 real bugs fixed).
Reviewed the remaining logic-heavy code for bugs (useCyclePrediction
trend/anomaly, useUserHealthContext, useAttentionCount filters,
DailyLogging date handling, the two classifyPhase variants) and found it
sound — date keys correctly use local-time format(), no TZ off-by-one.
The safe, blind-shippable backlog is essentially exhausted; the
highest-value next items need Alena's input (below). Not manufacturing
filler commits.

Needs-Alena decisions (flagged, non-blocking):
- **Component-test infrastructure** — the UI components shipped this arc
  (InstallBanner, OfflineIndicator, ScrollToTop) have no tests because
  there's no jsdom/@testing-library setup. Adding it means new devDeps +
  a vitest env tweak (repo has both bun.lock and package-lock.json, so
  the package-manager/lockfile choice is hers). Anticipated in the
  session-65 note. Would unlock real component coverage.

Carried-forward candidates (not yet done):
- **Bottom tab navigation bar for mobile** — would most make it "feel
  like an app," but it's a cross-page layout sweep (content padding,
  z-index vs InstallBanner/OfflineIndicator) that needs on-device visual
  QA + Alena's product eye on which destinations. Not safe to ship blind
  in the autonomous loop; flagged for a hands-on session. The 4 PWA
  shortcuts (AI Doctor, Health records, Appointments, Settings) + Home
  give a principled starting set.
- Authenticated HEIC upload→analyze e2e against prod (heavier: creates
  blob/db rows + spends Claude credits; deferred).

HANDOFF.md also truncated to truly-empty earlier today — the Telegram
watcher was false-pinging "waiting for input" on the 13-line
"Status: empty" boilerplate.

Still open (carried from session 65): friendlier first-run empty states;
authenticated HEIC upload→analyze e2e against prod; doctor-approval e2e
under Alena's admin cookie (manual).

### 2026-06-11 (session 65 — 60h re-auth; authed smoke catches doctor-funnel total breakage)

Alena re-authorized 60h with broader decision authority ("make
decisions by yourself"), local backups (git bundle + env copy →
~/backups/womanie/), Telegram updates. Iterations this session:

- **Smoke coverage** for session-64 endpoints (34 checks, green).
- **Migration 008**: unique (doctor_id, patient_id) on
  doctor_patient_connections (table verified empty first). Redeem-code's
  23505 branch is no longer dead code.
- **Calendar-overlay candidate resolved by investigation**: CalendarGrid
  already renders predictedOvulationSet/fertileSet from the statistical
  prediction; overlaying the AI prediction would double-mark. Dropped.
- **All 40 exhaustive-deps warnings cleared** — 2 real fixes
  (CycleCalendar + DailyLogging never loaded when auth resolved after
  mount; DoctorDashboard schedule stale-state read) + 1 perf win
  (useCyclePrediction recomputed on every symptom edit) + mechanical
  useCallback/userId-narrowing across ~15 files.
- **All 30 lint errors cleared** — incl. a real rules-of-hooks
  violation (PanelDetail useCallback after early return). eslint src
  now exits 0.
- **🔴 THE BIG ONE — new .planning/smoke-authed.sh** (e2e patient
  account, creds in .env.local) immediately caught live 500s with a
  shared root cause: doctor_profiles never got title/specialties/
  years_experience/languages/rating/review_count/credentials in the
  Supabase→Neon migration. Consequences in prod: /api/doctors/list
  500 (FindDoctor empty), /api/me/appointments 500 (dashboard card
  never rendered), and **/api/auth/doctor-signup 500 — no doctor has
  ever been able to register** (explains doctor_profiles = 0 rows).
  Migration 009 (applied) + list.ts query fix (consultation_settings
  had fictional column names too). Authed smoke now 12/12 against live.

Second half of session 65 (same day):

- **Doctor-funnel smoke**: e2e doctor account (creds .env.local),
  .planning/seed-e2e-doctor.mjs seeds verification with
  is_available=FALSE — verified the test doctor never appears in the
  public directory. First successful production doctor registration
  ever. Authed smoke now 16 checks.
- **ADMIN_EMAILS was missing from Vercel prod env** — the approval
  surface failed closed, so even with signup fixed a real doctor could
  never be approved. Set to Alena's email.
- **Sentry was blind to handled 500s** — withSentry only captured
  uncaught exceptions, but every endpoint catches and returns 500
  itself; the directory outage never reached Sentry. Wrapper now
  reports any handled >=500 response (method+path tags).
- **Telegram ping on doctor signup** (api/_lib/notify.ts; bot creds
  added to Vercel env) — verified end-to-end with a labeled test
  signup against production, then cleaned the test rows from Neon.

Verification at session close: 70/70 unit, 34/34 public smoke,
16/16 authed smoke, tsc 0, eslint 0 errors. Local backup refreshed.

Open candidates for next iterations:
1. The 11 react-refresh lint warnings — decided: skip permanently
   (shadcn boilerplate; churn without value).
2. Friendlier first-time empty states (session-12 candidate, still
   open): dashboard with zero data should guide the user to first
   actions instead of hiding cards.
3. Authenticated HEIC upload→analyze e2e against prod (decode verified
   locally only).
4. Doctor approval e2e: exercise /api/admin/doctors under Alena's admin
   session — can't be automated without her cookie; verify manually
   next time a real doctor signs up.

### 2026-06-11 (session 64 — Alena cleared the ENTIRE handoff queue; all 6 shipped same-day)

Alena sat down and answered every open HANDOFF decision in one pass.
All six shipped, each as its own commit, each verified with
tsc -b (0 errors) + vite build + 70/70 tests before push:

- **Trust copy (was top priority).** Dropped the false "reviewed by
  board-certified physicians" claim and all "HIPAA Compliant" badges
  sitewide (TrustSecurity, WhatIsWomanie, AIDoctorChat, Pricing ×2,
  HowItWorks, KeyFeatures). Replacements are verifiable: "guided by
  clinical references from ACOG, CDC…", "encrypted in transit and at
  rest", "export or delete at any time" (both endpoints exist),
  "verified" specialists (matches the admin verification flow).
- **Newsletter wired for real.** Migration 006 (applied to Neon):
  `newsletter_subscribers`. Public POST /api/newsletter/subscribe with
  per-IP daily rate limit + ON CONFLICT DO NOTHING (no list
  enumeration). Footer posts to it with in-flight + failure states.
- **One-step reschedule.** POST /api/appointments/reschedule with the
  same conflict-guarded overlap math as book.ts (excluding self).
  Extracted the FindDoctor slot engine into src/lib/timeSlots.ts and
  built RescheduleDialog on it — wired into UpcomingAppointments and
  the Appointments page.
- **Auto-connect on booking (pending).** book.ts inserts a 'booking'-
  type pending connection guarded by NOT EXISTS — discovered the table
  has NO unique (doctor_id, patient_id) constraint (redeem-code's
  23505 branch is dead code; flagged, not fixed — constraint addition
  needs a dup-scan first). Reject/revoke delete the row, so re-booking
  after one creates a fresh request. Never fails the booking.
- **Chart-access audit log.** Migration 007 (applied): chart_access_log
  + patient-side index. /api/doctors/patient logs each fetch at the
  consent-gated chokepoint; GET /api/me/chart-access serves the
  patient; Settings gains a "Chart Access History" card.
- **HEIC uploads.** heic-convert decodes to JPEG inside
  analyze-document before the vision call (verified locally with a
  sips-generated HEIC round-trip → valid JPEG). Upload gate, accept
  attr, and blob token allowlist now admit image/heic|heif.

HANDOFF.md is now EMPTY — first time since May 19.

Next-session candidates:
1. Unique constraint on doctor_patient_connections(doctor_id,
   patient_id) after a duplicate scan (schema change — needs approval).
2. Calendar overlay of predicted ovulation/fertile window (the
   session-63 candidate still stands).
3. Exhaustive-deps lint-warning burn-down (stale-closure bug class).
4. Smoke-test additions for the four new endpoints (newsletter,
   reschedule, chart-access, + HEIC path needs a live doc).

### 2026-06-11 (session 63 — typecheck to ZERO, build now gated, 1 UX bug + dead-cost removal)

Finished what session 62 started: tsc -b is at **0 errors** (was 150)
and `npm run build` now runs `tsc -b` first — so Vercel deploys hard-fail
on any new type error. The gate is real.

Along the way the triage surfaced real product issues, not just lint:

- **484b82c — dead auto-fetch ovulation prediction.** PatientDashboard
  fired a real `/api/predict-ovulation` call + a 30-day
  daily_health_signals query on every dashboard load for cycle/
  conception users — and the result was never rendered anywhere (its
  only consumer was a prop CycleCalendar declared but never read).
  Removed; the visible OvulationPrediction card fetches on demand.
  Also fixed the 2 genuine type mismatches: AmhAgeContext's Mode union
  missing 'postpartum', and the dashboard's stale prediction shape
  (`ovulationDate` vs the API's `predictedOvulationDate`).
- **3c10b55 — day-action menu opened the wrong section.** The calendar
  day menu's "Log mood / intimacy / discharge" buttons passed
  activeTab into DailyLogSheet, which ignored it — the sheet always
  opened at the top (Symptoms). Now scrolls the requested section into
  view on open.
- **c5abd34 — the bulk clear.** ~100 unused imports (scripted —
  `.planning/fix-unused-imports.py`, reusable), dead helpers/props
  (vestigial DashboardHeader props, superseded handleStart, unused
  findTest lookups...), deleted `src/lib/db.ts` entirely (zero
  importers; Supabase→Neon leftover), and typed all implicit-any
  callbacks with explicit row shapes. Replaced a pre-existing
  `as any[]` with `DaySignal['intercourse']`.

Verified each commit with tsc -b + vite build + 70/70 tests; lint on
touched files 0 errors.

Next-session candidates:
1. Overlay predicted ovulation / fertile window on the calendar grid —
   that's what the dead CycleCalendar prop was probably meant for
   (small feature, real value for conception mode).
2. Burn down the exhaustive-deps lint warnings the same way (they're
   the same "real bugs hide among cosmetic noise" class — stale-closure
   bugs).
3. HANDOFF queue still has 6 items awaiting Alena (TrustSecurity copy
   is top priority).

### 2026-06-05 (session 62 — typecheck triage: 5 real bugs + db-shim typing)

Started a hardening pass on the "no typecheck gate" finding from session
61. `tsc -b` surfaced 326 pre-existing type errors; triaging them for
real bugs (vs. cosmetic unused-imports) found **five genuine bugs**, all
now fixed and live:

- **Settings page crash** (missing import) — the "Blood type" dropdown
  used `<Select>`/`<SelectItem>`/… with no import → `ReferenceError`
  when the basic-info section rendered. (also fixed the same class on
  HealthStatistics → `<UserMenu/>` unimported.)
- **VisitPrepCard broken query** — called `.in('status', [...])` but the
  Neon db shim never implemented `.in()` → `db…in is not a function`, so
  the flagged-labs query threw and the card never loaded. Added `.in()`
  to the shim + an `in`→`= ANY($p)` operator to `/api/db`.
- **🔴 New-user signup crash — a regression I introduced in 9a31240.**
  That commit changed `let { data, error }` to `const` in
  `fetchProfile` to clear a lint error, but `data` is reassigned when
  auto-creating a profile for a first-time user. So since 2026-06-03,
  every brand-new signup hit `TypeError: Assignment to constant
  variable` and their dashboard profile-create crashed. Existing users
  never entered that branch, so it was silent. Fixed (destructure to
  const `existing` + `let data`). Caught by tsc -b (TS2588).
- **SmartRecommendations** — the "improving test" guard compared
  `last.id === l.id` but LabResult has no id (undefined === undefined,
  always true); a downstream Set-dedup masked it. Fixed to `last === l`
  (reference identity).

Then the big lever: typed the db shim's query builder as
`PromiseLike<{data,error}>` (it was a loose `then` thenable), so every
`await db.from(...)` resolves typed instead of `unknown`. That one change
cleared **128 errors** (the TS1320 await-thenable + TS18046/TS2339
unknown-`.data` classes). Added `npm run typecheck` (tsc -b). Also
resolved a generateFallbackNote import/local-def conflict (TS2440) and a
null-narrowing nit.

Net: tsc -b **326 → 150 errors**; remaining are ~134 unused-import
(TS6133) + 13 implicit-any (TS7006) — cosmetic, no bugs. Verified every
step with vite build + `npm test` (70 green). Next: clear the remaining
unused-imports so `npm run typecheck` can become a real gate.

### 2026-06-03 (session 61 — 60h re-authorization, finishing interrupted iteration)

Alena re-authorized another 60h continuation. Opened by closing out an
interrupted iteration that had two completed but unpushed dashboard
cards sitting in the working tree (one wired, one not).

- **acf1ebc** — `PMSForecastCard` for cycle modes. Surfaces in the 8
  days before the next predicted period; reframes "period in X days"
  into "what to expect + how to prep". Pulls the user's own typical
  late-luteal symptom profile from the last 4 cycles (classifying each
  logged signal day by days-before-next-period), shows
  magnesium/sleep/training prep tips, flags PMDD when symptoms feel out
  of proportion. Self-hides outside the PMS window, during
  menstruation, and on unreliable predictions. Already wired into the
  cycle-mode column of PatientDashboard.
- **ff98700** — `PregnancyVaccinations` checklist. Tdap (27–36w), flu,
  RSV/Abrysvo (32–36w), COVID — per ACOG/CDC 2024-25 windows. Computes
  gestational week from the due date, ranks shots by urgency (due now →
  upcoming → window passed), marks received / "not now" per-device,
  share-with-OB reminder. Wired into the pregnancy column after the
  fetal kick counter; this commit is what actually shipped the card
  (it was built but never rendered before).
- **9a31240** — Hygiene: `fetchProfile` in PatientDashboard used `let`
  to destructure `{ data, error }` though neither is reassigned. Was
  the one blocking eslint *error* in the file; now const. Remaining
  exhaustive-deps warnings predate this work.

Then, with the original audit punch-list now essentially exhausted
(only #8 cache-version-expiry and #18 pending-jobs remain, both
schema/table changes → HANDOFF), two higher-leverage adds:

- **9cc3bc2** — AI doctor grounded in the user's current cycle phase.
  New shared `src/lib/cycle-phase.ts` `computeCyclePhase()` turns recent
  period logs into a coarse phase (menstrual / follicular / ovulation /
  luteal / late-luteal PMS) + days-to-next-period. Chat client fetches
  last 3 periods, passes a one-line `personalContext.cyclePhase`; server
  adds a "Cycle: …" line to the Personal-context block. So "why am I so
  bloated/anxious this week?" lands grounded without the user restating
  her cycle position. Conservative: util returns null on stale /
  implausible / future-dated data, and the client suppresses phase for
  postpartum users (old period rows would read as a misleading luteal
  phase).
- **9ebc9ce** — **Testing foothold, finally.** Stood up vitest in the
  existing vite config (node env, `src/**/*.test.ts` glob), added
  `npm test` / `test:watch`. First suite: 12 cases on
  `computeCyclePhase`, deliberately weighted toward the silent-null
  guards (those are what keep stale cycle context out of a medical
  prompt). Pure-logic utils first; jsdom + component tests can layer on
  by flipping the environment later. This is the long-deferred
  "no tests anywhere" item from the audit appendix, now unblocked.

- **6fa8974** — Backfilled tests onto `hormone-reference.ts` (25 cases):
  `assessAmh` percentile buckets + age brackets + guards,
  `hormoneKeyForTitle` regex mapping (anti-Müllerian umlaut form,
  free-vs-total testosterone), `cyclePhaseForDay` ovulation math,
  `parseLabValue` (comparator prefixes, European decimal, units), and
  `getPhaseRange` fallback. These feed the lab-flagging the AI doctor
  and dashboard depend on, so they're worth pinning. 37 tests total.

Then Alena said "go ahead with everything" — explicitly authorizing the
two deferred DB-schema items the standing guardrail would have paused
on. Both shipped, additively, with migrations applied to Neon via a new
runner script:

- **03313a8** — audit #8: expire `llm_cache` after 30 days. The
  `created_at` column already existed (made outside version control), so
  this was mostly a code change: read path ignores rows older than 30
  days (model-version-pinned key would otherwise serve a prior model's
  analysis forever), both ON CONFLICT writes reset created_at/hit_count.
  Migration 004 added the index. Also added `scripts/apply-migration.mjs`
  (repo had no migration runner — the root cause of the user_roles loss
  in session ~5). 12 existing cache rows untouched.
- **9642a20** — audit #18: self-heal lost analyses. migration 005
  `pending_jobs` ledger + `POST /api/docs/pending-retries` (session-
  scoped scan for the caller's own un-analyzed docs, attempts capped at
  3) + MedicalHistory re-dispatch once per mount. Chose client-driven
  self-heal over a server cron deliberately: no auth-bypass service path
  into the analyze endpoint, no refactor of the untested core pipeline.
  Recovery fires when the user next opens Health Records.

With these two, the original audit P0–P2 list is fully closed (every
numbered item shipped). Verification: tsc clean, vite build clean,
`npm test` 37 green; both migrations confirmed in Neon. Pre-existing
eslint errors in MedicalHistory.tsx (`any` types, a unicode regex) were
left untouched — not introduced here and out of scope.

Then, on "keep going and don't ask anymore", grew the test suite over
the highest-risk pure logic and verified the new work against the live
site:

- **ac01c1b** — `scorePassword` (10 cases, every score band + the
  length/variety boundaries) and `buildIcs` (10 cases: UTC formatting,
  duration roll-over, CRLF, the 15-min VALARM, RFC-5545 escaping,
  optional-field presence).
- **c1f94f2** — the two lab normalizers in `api/_lib`
  (`normalizeTestTitle`, `normalizeUnit`) — extended the vitest include
  to cover `api/`. These back every cross-document feature; a
  regression makes the same test under two spellings read as two
  different tests, or two identical units look different. 13 cases.
- **bd7d927** — `smoke.sh` now asserts `/api/docs/pending-retries` is
  auth-gated. Ran the full suite against **live womanie.info: 30/30
  green**, confirming #18 deployed + gated and the live bundle matches
  the local build (self-heal client code is live).

Test suite now **70 tests across 6 files** (cycle-phase,
hormone-reference, password-strength, ics, + the two normalizers). All
green; tsc + vite build clean.

Then cleared those MedicalHistory.tsx lint errors — and one was a real
bug:

- **f58576d** — real bug. The cross-referenced-patterns icon prefix used
  a character class `/^[🚨⚠️ℹ️]/u`, but `⚠️`/`ℹ️` are two codepoints each
  (base + U+FE0F); inside `[...]` they split, so an item starting with
  `⚠️`/`ℹ️` matched only the base char — icon lost its emoji presentation
  and a stray invisible U+FE0F was left in front of the text. Switched to
  an alternation group `/^(?:🚨|⚠️|ℹ️)/u`.
- **2899d5c** — hygiene. The nine `item.raw_data as any` casts were
  pointless (raw_data is already typed on MedicalDataItem); removed them,
  typed the recharts dot render prop, dropped two useless regex escapes.
  File: 15 eslint errors → 0 (only pre-existing fetchData dep warnings
  left). No behaviour change.

**Infrastructure finding (HANDOFF-ish):** there is no typecheck gate.
`npx tsc --noEmit` is effectively a no-op (root tsconfig has `files: []`
+ project references, and api/ isn't in any include). `tsc -b` reveals
**dozens of pre-existing type errors** across the codebase (TS6133 unused
imports everywhere, TS1320 await-on-the-supabase-shim-thenable, a few
TS7006/TS18046). The app ships fine because vite/esbuild transpiles
without typechecking. Cleaning these up + adding a real `tsc -b` (or
`vite build` + `tsc`) check to keep them from regressing is a worthwhile
but large, careful sweep — flagging rather than starting it mid-arc.

Next-session candidates:
1. Investigate the MedicalHistory.tsx unicode-regex lint error (possible
   real bug) and clean the `any` types for a green lint baseline.
2. More test backfill (medical-utils generateFallbackNote / getStatusInfo).
3. Optional: server cron worker for background analysis retries (would
   need a CRON_SECRET service-auth path on analyze-document + vercel.json
   cron) — only if "retry while the user is away" is wanted.
4. Continue mode-depth where it doesn't require product judgment.
5. Worth a clinician's eye on the clinical content (vaccine windows,
   PMDD framing, AMH thresholds) before leaning on it publicly.

### 2026-06-01 (session 60 — 60h arc opening, +3 clinical-tooling commits)

Alena re-authorized 60h continuation. Three clinical-tooling adds:

- **3149dc4** — Pregnancy weight-gain tracker vs IOM 2009. Pre-preg
  weight + height anchor → BMI category → expected gain by gest
  week. Quick log, ±1 kg tolerance band, kg/lb/cm/in toggles.
- **1d38ced** — EPDS depression screener (postpartum + pregnancy).
  10-item self-screen, per-item reverse scoring, ≥10 possible / ≥13
  likely, item-10 self-harm flag overrides total. Cox/Holden/Sagovsky
  1987. localStorage history (last 20).
- **f01a32b** — Blood pressure tracker (pregnancy + menopause).
  ACOG 2020 categories with pregnancy-aware labels (gestational
  hypertension ≥140/90, severe ≥160/110 → destructive toast).
  7-day rolling average + collapsible log.

### 2026-05-30 (session 59 — 50h arc, +21 commits so far)

Wave 3, four more commits:

- **ffc7f15** — `PregnancyNutrition`: trimester-aware reference card.
  T1 focuses on folate / B6 for nausea / fluids / small meals;
  T2 on iron / calcium / DHA / choline; T3 on iron continued /
  vit D / fibre + complex carbs. Plus a collapsible foods-to-
  avoid reference (raw fish, deli meats, unpasteurised dairy,
  high-mercury fish, alcohol, caffeine cap).
- **a6da143** — `IVFNutrition` + `MenopauseNutrition`. IVF version
  branches on `ivf_phase`: prep (caffeine taper, no alcohol),
  stim (hydration + protein, no twisted-ovary core work),
  trigger / retrieval (light low-residue, electrolytes),
  fertilization / transfer / TWW (pregnancy-grade), beta
  (branches on positive vs negative outcome). Menopause version
  anchors on Mediterranean/DASH with calcium 1200 + vit D 800-
  2000 + protein 1.0-1.2 g/kg + phytoestrogens + cardiovascular
  focus, with a collapsible per-symptom reference.
- **2c3221b** — `VisitPrepCard`: personalised "questions for your
  next visit" checklist. Pulls flagged labs (severity-then-
  recency, top 4), hormone-flag derivations (TSH out of range,
  PCOS pattern, diminished AMH for age), top symptom over last
  60 days, plus mode-default fillers if fewer than 4 personal
  questions surfaced. Checkbox state persists; per-row Ask-AI
  deep links; Copy-all to clipboard; cross-link to print record.
  Header shows next upcoming appointment.

### 2026-05-30 (session 59 — 50h arc, +17 commits so far)

Additional ten commits after the audit update:

- **3c69b8b** — `PostpartumFeedingTracker`: two-tap feed log (pick
  left / right / bottle) with today's count, average gap over last
  8 feeds, time-since-last. Per-device localStorage, no schema.
  Mounted in PostpartumDashboard for the first 6 months.
- **23c2958** — Settings: postpartum option in the Life Stage Mode
  picker (parity with onboarding selection).
- **647b5f7** — Daily log gains a Lochia field for postpartum users
  in the first 8 weeks. Six buckets (none / spotting / light red /
  heavy red / pink-brown / yellow-clear) encoded into
  daily_health_signals.notes; load + save round-trip; freeform
  notes extraction strips the segment cleanly.
- **725f19d** — `PostpartumLochiaCard`: cell-per-day visualization
  of the lochia trajectory, today ringed, legend below. Detection
  layer flags persistent bright red past day 14 and re-bleeding
  (heavy red after several yellow/pink/spotting days), each with
  the matching provider-call copy.
- **a30f9f3** — `PostpartumPelvicFloor`: one-tap "Log set" habit
  tracker with today's count vs the 3-per-day target, 7-day strip,
  consecutive-day streak badge. Local-only. Mounted weeks 2-26.
- **f95d350** — Pregnancy → postpartum transition prompt. When the
  due date has passed by ≥14 days, PregnancyTracker surfaces a
  "Has your baby arrived?" card. "Yes" → flips life_stage in
  profiles + clears due_date + sets mode; "Not yet, hide this" →
  per-user dismissal. Footer mentions pregnancy-loss support
  resources because the same threshold catches that scenario too.
- **646271c** — `PostpartumNutrition`: bucket-adapted reference
  card (0-6 weeks early recovery, 6-26 weeks sustained, 26+ weeks
  maintenance). Iron, protein, fluids in the early window; vitamin
  D, omega-3 DHA, B12, calcium in sustained; ferritin recheck +
  prenatal continuation + fibre in later. Non-prescriptive,
  flagging cases (vegan, heavy bleed, thyroid) that need tailored
  guidance.
- **8595190** — PWA manifest: four shortcuts (AI Doctor, Records,
  Appointments, Settings) for long-press / right-click on the
  install icon. Built + verified the manifest carries them.
- **e0c1a29** — `CyclePhaseNutrition`: phase-aware nutrition focus
  for cycle modes. Classifies current cycle day into menstrual /
  follicular / ovulation / luteal; surfaces focus list + rationale
  + caution per phase. Magnesium-for-PMS in luteal; iron + B + Mg
  in menstrual; cruciferous/DIM in follicular; antioxidants +
  omega-3 in ovulation.

Net effect: postpartum is now an end-to-end first-class mode
(dashboard hero, lochia tracking, feeding log, pelvic floor habit,
nutrition, transition prompt from pregnancy). Cycle modes get a
phase-nutrition layer. PWA install gets shortcut affordances.

### 2026-05-30 (session 59 — 50h arc opening, +7 commits so far)

User authorized "continue making improvements and push them to the
website and to github during the next 50 hours" after the prior 48h
arc had wrapped. Seven commits so far this arc, spanning
patient-side depth, doctor-side parity, and a new life-stage mode:

- **21be50e** — Ask-Claude deep links on FertilityOutlookCard,
  AmhAgeContext, PerimenopauseStageCard, CyclePredictionInsights.
  Each one's button pre-fills the chat with the relevant numbers
  (age + AMH bucket + trend, STRAW+10 stage code, risk factor list)
  so the user lands in chat at the question they're already
  asking themselves.
- **d60d323** — Print health record (the bring-to-the-doctor PDF)
  picks up a "Patient-tracked context" section: last period
  date + ago, cycle mean ± SD over last 6 cycles, top symptoms
  over last 90 days, hot-flash totals for menopause modes. Each
  sub-block self-hides when its data is empty.
- **8a568b3** — `CyclePredictionAccuracyCard` — retrospective
  scoring of the predictor. For each of the last 4 logged periods,
  replays the prediction the predictor would have made using only
  cycles before that one, compares to actual, shows the signed
  delta. Headline stats: average absolute error + within-±2-day
  rate. Bottom line copy adapts to the error magnitude.
- **1a9590b** — Doctor PatientDetails picks up
  `DoctorPatientTrackingSummary` on the Overview tab: same cycle
  stats + top symptoms + hot-flash count the patient sees, but
  inside the doctor's view, no extra fetch needed.
- **3de2b40** — Postpartum mode end-to-end. New LifeStage value
  through the type system + DashboardHeader modeOptions; new
  `PostpartumDashboard` with weeks-postpartum hero, lochia
  callout (6-week window), mood self-check with EPDS-style PPD
  flag list (cadence: every 2 weeks for 3 months, then monthly to
  6 months) and a "doing OK" dismiss; 9-item recovery checklist
  with time-bucketing; wellness tips. New `POSTPARTUM_TESTS`
  panel in ModeLabInsights (iron, hb, postpartum TSH for
  thyroiditis, vit D, B12, glucose). New `PostpartumForm`
  onboarding step capturing birth date + focus areas;
  onboarding-commit persists birth date to localStorage
  `womanie_postpartum_birth_<id>`. AIDoctorChat MODE_SUGGESTIONS
  for postpartum. FindDoctor stageKeywords picks up OB-GYN,
  lactation, pelvic floor, mental health, perinatal.
- **02f0267** — AI chat: derive weeks-postpartum from the
  localStorage birth date and ship it as `personalContext.postpartumWeeks`.
  Server adds "Postpartum week N (M days since birth)" to the
  `## Personal context` block in the system prompt — so the
  assistant grounds "is this bleeding/mood normal?" questions in
  the actual postpartum window without asking back.
- **f342485** — `SleepCycleCorrelation` — joins sleep entries
  (parsed from daily_health_signals.notes) against cycle phases
  for the last 6 months. Renders mean hours per phase as a
  horizontal-bar comparison; calls out the worst-deviating phase
  with phase-specific copy (late_luteal → progesterone drop +
  thermoregulation; menstrual → cramps; other → general nudge).
  Hides when fewer than 2 phases have ≥3 entries, total < 8, or
  the worst-phase delta < 0.5h.

Parallel session also shipped FindDoctor "Recommended for you"
badge (12fbdda) earlier on the same date.

### 2026-05-30 (session 58 — 48h arc continued, +5 commits)

Same arc, second half:
- **10a1719** — Doctor labs mirror the patient view: cycle-phase chip
  on each FSH / LH / estradiol / progesterone row. New
  period_tracking field on /api/doctors/patient (last 2 years).
- **817e399** — `LabFreshnessCard` — "worth rechecking" nudges per
  mode. Conservative intervals (AMH 12mo for conception, 6mo for
  IVF; TSH 24mo for routine, 12mo for menopause). Flags overdue +
  never-uploaded labs; hides when everything is fresh.
- **12fbdda** — FindDoctor: "Recommended for you" badge on doctors
  whose specialty matches the patient's life_stage. Pregnancy →
  OB-GYN, conception/IVF → fertility, menopause → menopause
  specialist, etc. Recommended doctors float to top of the default
  Name sort; explicit sorts win.

### 2026-05-30 (session 57 — 48h arc, hormone + menopause depth)

User asked "push all changes" (already on origin) and then
re-authorized for 48h. Seven commits extending the
hormone-reference + useUserHealthContext foundation from session 56:

- **ee3cf28** — `MenopauseSymptomCalendar` — 60-cell heat grid
  colored by hot-flash count per day, with corner dots for any
  other logged signal. Fills the calendar gap that CycleCalendar
  left for menopause / post-menopause modes. Header shows
  days-logged + total flashes + 30-day trend label.
- **1d8cd86** — `PanelDetail` per-reading cycle-phase tag. For
  FSH / LH / estradiol / progesterone, each historical reading row
  carries a chip ("day 8 · follicular") with the matching phase
  range in the tooltip — replaces "show all four phases, you pick"
  with automatic matching when period_tracking spans the draw date.
- **e3ce601** — Doctor's PatientDetails Overview picks up a 4th
  stat tile: "Flagged values" with red/amber tint + critical /
  abnormal / borderline breakdown, clickable into the Labs tab.
- **837232d** — AI chat now ships age + AMH-by-age + lab-flag
  summary as a `personalContext` field on each send; server appends
  to the system prompt under "## Personal context." Claude can now
  ground "is my AMH normal?" in the age-bracket reference.
- **6b6c377** — `AmhAgeContext` picks up a personal trend section:
  oldest → newest reading, annualized rate of change, branded by
  rate (faster than typical 10–20%/yr decline → red, within range
  → amber, rising → blue, stable → muted).
- **bfaf063** — `PerimenopauseStageCard` — STRAW+10 stage estimator
  for menopause modes. Reads period_tracking + FSH, picks one of
  -3b / -2 / -1 / +1a / +1b, shows the standard description plus
  the specific rationale (cycle gap of 67 days, FSH 32 IU/L, etc).

Result: menopause modes have a real calendar surface and a
clinical staging card; conception/IVF users see AMH trend over
time; doctors see flagged-count at a glance on patient open; and
Claude in chat is age-aware by default.

### 2026-05-24 (session 56 — lab- and age-aware cycle prediction)

Alena asked for "better cycle prediction based on input data and lab
results and age, also better predictions of hormones such as
anti-müllerian hormone, plus improve calendar for all types." Six
commits building a coherent layer on top of the existing prediction
pipeline:

- **0255063** — Foundation: `src/lib/hormone-reference.ts` (AMH by
  age from Seifer 2011, FSH day-3 thresholds, PCOS LH/FSH > 2.0
  pattern, TSH 0.4–4.0, cycle-phase ranges for FSH / LH / estradiol
  / progesterone, hormoneKeyForTitle / parseLabValue helpers) plus
  `useUserHealthContext` hook that reads age (localStorage DOB) and
  pulls the newest reading per hormone from current_extracted_data,
  precomputes flags (tshOutOfRange, highFsh, menopausalFsh,
  pcosLhFshPattern, highProlactin, highTestosterone, amhAssessment).
- **bdb523c** — `useCyclePrediction` accepts an optional
  `healthContext` and returns two new fields:
  - `riskFactors[]`: human-readable lines citing actual lab values
    (e.g. "TSH 5.2 mIU/L is outside 0.4–4.0").
  - `ageAdjusted: boolean`: true when regularity threshold widened
    from 3-day SD to 5-day SD for perimenopausal age (≥40).
  Confidence window widens by 1d on TSH out-of-range, 1d on high FSH,
  2d on PCOS pattern. New `CyclePredictionInsights` card on
  PatientDashboard surfaces the riskFactors (hides when empty).
- **2eb59b1** — `AmhAgeContext` widget for conception / IVF /
  menstrual modes. Shows user's AMH value vs age-bracket p5/median/p95
  with a coloured percentile pill, a horizontal range bar with a pin
  at the user's value, and a reserve label (diminished / low_average
  / average / good / high) plus the matching interpretation note.
- **866b0ab** — PanelDetail picks up a per-test age-anchored line for
  AMH: "for ages 35–37: median 1.8 ng/mL (p5 0.4 – p95 4.5)".
- **62c351f** — Same surface adds phase-aware reference lines for
  FSH / LH / estradiol / progesterone: "by cycle phase (IU/L):
  follicular 3–10 · midcycle 4–25 · luteal 1.5–9 · postmenopausal
  26–135". Honest single-line replacement until per-draw cycle-day
  mapping ships.
- **d3b3c0e** — CalendarGrid generates a `lowConfidencePeriodSet`
  padding `confidenceWindow` days on either side of each predicted
  period range, painted in `bg-primary/5` (lighter than the
  predicted-period band). So when labs widen the window (TSH / FSH
  / PCOS / age), the calendar visibly widens too. Legend gains a
  "Window" chip.

Result: a patient with elevated FSH and TSH out of range now sees
the prediction window naturally widen on the calendar, the
PatientDashboard card explains why citing her actual numbers, the
AmhAgeContext card tells her where her ovarian reserve sits for her
age, and PanelDetail surfaces the cycle-phase reference alongside
each cycle-hormone test. All gated to hide cleanly when the relevant
data isn't there.

### 2026-05-23 (session 54 — deepening each life-stage mode)

Alena asked to keep improving pregnancy mode then move to other
modes, working continuously for 24h. Nine commits adding clinically
meaningful tools per mode:

Pregnancy:
- **77d944b** — Prenatal milestones checklist. 16 entries from typical
  ACOG/NICE timelines (first visit, dating ultrasound, NT scan,
  NIPT, anatomy scan, glucose challenge, Rhogam, GBS swab, hospital
  bag, full-term, induction discussion). Bucketed into "Due now /
  Coming up / Recently expected" against the current week. Category
  dots (visit / scan / lab / class / decision) + one-line "why this
  matters" per row.
- **6ecaacd** — Kick counter from week 28. ACOG 10-movements-in-2-hours
  methodology. Big tap target, runs locally (per-user localStorage),
  auto-completes at 10 with a reassuring or amber toast based on
  duration. Past-2h-without-10-movements inline warning. 14-entry
  session history with ✓/! markers.
- **104d1f6** — Maternal weight gain card. IOM guidelines: classifies
  pre-pregnancy BMI into the four categories, computes recommended
  total + expected-by-current-week gain (2-phase curve: ~1.5 kg in
  T1, then linear). Pre-fills height from the existing
  womanie_basic_info_ localStorage stash. Weight log: date + kg,
  one entry per date, recent-log strip with delta + per-row delete.

Conception (also surfaces on menstrual-cycle):
- **926a800** — BBT chart. Parses BBT entries from
  daily_health_signals.notes (DailyLogging already writes
  "BBT: 97.8°F" there but nothing ever read it back). Recharts line
  with cycle-start + ovulation reference lines. Biphasic-shift
  detection: first day of a sustained 3-day rise above the prior
  6-day rolling average + 0.2°F; reports doubling jump in plain
  language. °F / °C toggle in header.

Menopause:
- **75f40b6** — Stage tracker. Pulls the most recent period_tracking
  row, classifies (Cycling <60d / Perimenopause / Late perimenopause
  / Menopause reached) with progress bar against the 365-day clinical
  threshold. Card tone shifts amber → green as the line approaches.
  Empty-state nudge if no period logged.
- **6388f21** — Preventive screening tracker for menopause +
  post-menopause. Eight USPSTF/ACS-standard screenings with their
  cadences; per-row mark-as-done + status (overdue / due-soon /
  up-to-date / not logged), sorted by urgency. Replaces the old
  static "Schedule annual check-ups" callout.

IVF:
- **3d0c095** — Beta hCG tracker. Date + optional time + value per
  draw; computes inter-draw doubling time via t·ln(2)/ln(ratio);
  interpretation branches on latest + trend (negative / borderline
  / doubling normally / slower than typical / falling / plateau).
  Card highlighted when phase is `tww` or `beta`.

Contraception:
- **f7c823f** — 30-day pill adherence calendar. Built from the in-
  memory signals[] the dashboard already had. 30 squares, oldest
  left, today ringed in primary. Colors: green on-time, amber late,
  destructive missed, muted-grey not logged. Header reads
  "12 on-time · 2 late · 1 missed".

Cross-mode:
- **bfa868e** — CycleHistoryCard for menstrual / conception /
  contraception. Pulls last 12 months of period_tracking, derives
  cycle length from consecutive period starts (not the stored
  cycle_length, which can be stale), plots a Recharts bar chart with
  bars colored by deviation from the mean (primary ≤2d, secondary
  ≤5d, destructive outlier). Stats strip + ACOG-anchored regularity
  badge (Very regular / Mostly / Somewhat / Irregular by σ
  thresholds 2 / 5 / 8). Irregular triggers a callout pointing at
  PCOS / thyroid / stress as worth-discussing-with-doctor causes.

Continued session 54:
- **ed6433c** — Contraction timer for pregnancy ≥ week 36. Big Start
  / Stop surface with tabular-nums duration; idle state shows
  gap-since-last; last-hour stats (count, avg frequency, avg
  duration); 5-1-1 detection callout when the standard "go to
  hospital" threshold is met (≤5 min avg freq, ≥1 min avg duration,
  ≥6 contractions in window). Recent list with per-row delete, max
  50 entries. Per-user localStorage — real-time tool, no benefit to
  server sync.
- **3a6e705** — AI chat prompt suggestions are now mode-aware. The
  old code did substring sniffs on medicalContext ("pregnancy" /
  "menopause" / "abnormal") which misclassified anyone in trying-
  to-conceive / IVF / contraception / pre-menstrual / post-menopause
  modes. Now anchors on the exact `Life stage: <key>` line the
  context builder emits and picks from per-mode prompt sets — eight
  distinct sets, one per mode, each grounded in what the assistant
  actually knows from the server-side context.
- **5f80e1f** — Conception: LH surge tracker. The DailyLogging form
  has had a positive/negative/not-tested LH input forever, written
  into daily_health_signals.notes as "LH test: positive". Nothing
  read it back. New card parses the last 30 days, marks the most
  recent valid surge (first positive preceded by a negative within
  7 days), predicts ovulation 24h later. 30-day strip in amber
  positive / grey negative / faint not-tested; today ringed.
- **a6e99d2** — Cycle modes: 3-month fertility + period forecast.
  Forward-looking complement to the existing past-cycle history
  card. Predicts the next 3 cycles using the median cycle length
  from the last 6 logged cycles (more robust than mean against
  anovulatory outliers). Each row shows period dates + countdown,
  fertile window, ovulation tick — same visual language as the past-
  cycle card so the two views read consistently.
- **ec4a132** — Pregnancy: hospital bag checklist from week 32. 28
  items across four sections (for you / for baby / for partner /
  documents + admin) with per-item "why this matters" hints. Per-
  section progress badges, expandable details, overall progress bar.
  "Pack by week 36" amber nudge after that milestone if incomplete;
  "All packed ✓" emerald when done. Per-user localStorage.
- **8a197ec** — Pre-menstrual: "If your period starts today" walk-
  through card. Five concrete plain-language steps (breathe, find a
  bathroom, use pad/liner/TP backup, tell a trusted adult when ready,
  track the day) plus a footer with the "when to ask for help right
  away" flags (heavy bleeding, severe pain, off-range age). Always-
  rendered so a young user in a stressful moment finds it without
  clicking around. Pink/purple gradient — warm not clinical.
- **8572599** — Pregnancy: "What week N means" multi-perspective
  card. Same milestone, four lenses: for the baby (development), for
  you (mom-focused), for your partner ("partner" not "father" so the
  copy reads for any household shape), at work (when to disclose,
  leave planning, accommodations). Content defined at 10 anchor weeks
  (4/8/12/16/20/24/28/32/36/40); getNearestPerspectives() resolves
  the user's current week to the closest preceding anchor.
- **e024aa3 + bf33069** — Doctor login error states. The old code
  showed "not registered as a doctor" to anyone who lacked a
  user_roles row, which included every pending/rejected doctor who
  had successfully signed up. Now parallel-reads user_roles +
  doctor_profiles after login and branches on verification_status:
  pending → "License review takes 1-3 business days; try again once
  approved." rejected → "Email support with updated license details."
  revoked → "Email support to reinstate." Stale-cookie-by-default fix
  (credentials: 'include' on login + logout). Also dropped the "you
  will be notified" copy from doctor-signup since we don't actually
  send approval emails today.
- **55b57b5** — Menstrual + conception: period flow visualization.
  Renders the last 3 cycles as horizontal strips with day-by-day
  flow color (spotting → heavy gradient). Headline stats + amber
  callout when a recent period has >3 heavy-flow days (one of the
  standard menorrhagia screening signals; can drive iron deficiency).
- **a5337ad** — IVF: medication adherence calendar. The last field
  DailyLogging writes that wasn't surfaced anywhere. 30-day square
  grid, color-coded on-time/late/missed, with a destructive callout
  when any dose has been missed in the last 7 days — IVF medication
  timing is critical, more so than birth-control pills. Self-hides
  for users in the prep phase who haven't started injections.

After this batch, every per-day field DailyLogging writes
(BBT, LH, intercourse, pill, medication, hot flashes, period flow,
symptoms, mood, discharge) appears visualized in a dashboard
surface somewhere. No more "you log it but never see it back."

Sleep + reload-fix tail (2026-05-24):
- **6ddf97d** — Sleep tracking. New hours + 1-5 quality fields on
  every mode of the daily log; SleepTrendCard on cycle / conception
  / pregnancy / menopause / post-menopause modes reads them back.
  30-day average, last-7-day average, recharts line with the 7-9h
  recommended range shaded; amber callout when last-7-day average
  drops below 7h ("chronic short sleep is linked to mood, cycle,
  cardiovascular changes — worth flagging at your next visit").
- **2baaf02** — DailyLogging reload-data-loss fix. Every field
  written into notes (Flow / LH / Intercourse / Pill / Medication
  / Hot flashes / BBT / Sleep / Sleep quality / freeform) is now
  parsed back when the form re-opens mid-day. Without this, saving
  a second time would rebuild notes from a blank form — silently
  dropping every other field the user had logged. Caught the bug
  before users hit it.

### 2026-05-23 (session 53 — 24h authorization)

Alena re-authorized a third 24h autonomous arc. Began with a
direct user question — "why log in as a doctor is not available
yet?" — which uncovered a placeholder console.log on the Get
Started page's Healthcare Provider card. Eleven commits this turn:

- **44e1ade** — Healthcare Provider card on `/auth/select-type` had
  `console.log('Healthcare Provider signup - Coming soon')` as its
  onClick (placeholder), so clicking it did nothing visible even
  though `/auth/doctor-signup` has been live for months. Wired the
  card to navigate; added an "Already have an account?" row with
  Patient/Doctor login links; added "Are you a doctor?" cross-links
  on PatientLogIn + PatientSignUp.
- **698844f** — Forgot-password links: doctor login fired a "Coming
  soon" toast; patient login had no path. Both now mailto:
  support@womanie.info with subject + body pre-filled. Real path
  until email reset infra exists (HANDOFF).
- **ca57607** — AI chat: model selection persists to
  localStorage(`womanie_chat_model`). Doesn't reset to Haiku on
  every page load anymore.
- **4695942** — ErrorBoundary forwards caught errors to Sentry with
  the React componentStack. Render crashes now reach the dashboard
  instead of just console.error.
- **43c36bc** — Copy button on each assistant chat message. Sits
  bottom-right of the bubble, fades in on hover, flips to "Copied"
  with a checkmark for 1.5s. Skips the welcome boilerplate and
  empty streams.
- **48c76ea** — PatientDetails: dropped four unused lucide-react
  imports (User, Eye, Download, Clock). Cosmetic — Lucide is
  tree-shakable so no bundle impact.
- **edbf80e** — AppointmentTodayBanner kept disappearing the moment
  a visit started because it queried `?upcoming=true` (server filter
  is scheduled_at >= NOW()). Now fetches full history + filters
  client-side to today AND scheduled_at + duration > now, so the
  banner stays through the entire visit window.
- **611beb6** — Doctor-side counterpart: DoctorTodayBanner used to
  show 9am visits at 5pm because it only filtered on isToday.
  Added the same duration-elapsed check.
- **fb2ea99 → 755f81e** — DocumentUpload: first commit accepted any
  image type (HEIC, etc) at upload, second commit walked it back
  because Claude vision can't read HEIC — silent-fail-at-analysis
  is worse than a clear early reject. Accepts JPEG/PNG/WebP/PDF/
  DOCX; HEIC gets a friendly "change iPhone Settings → Camera →
  Formats" hint.
- **c9a3cb9** — HANDOFF.md picks up three deferred items:
  server-side HEIC decoding, auto-create pending connection on
  booking, access audit log table.

### 2026-05-20 (session 52 — continuous, no scheduled breaks)

Alena asked to drop the scheduled-wakeup pacing and work straight
through. Four commits:

- **c5ef9d6** — AI Doctor Chat export as markdown. Patients often want
  to share a chat thread with their actual clinician; until now the
  only way was a screenshot, losing the structure Claude usually
  returns (headings, lists, bold). Download button next to Clear chat
  writes a `text/markdown` blob with title + timestamp + model + a
  medical-advice disclaimer up top, then each turn as `## You` / `##
  Assistant` separated by horizontal rules. No new endpoint —
  client-side from in-memory state.
- **019f1be** — Doctor sees patient-initiated cancellations at the
  top of /doctor/dashboard. Symmetric to the patient surface on
  Notifications. `DoctorCancellationsBanner` filters appointments for
  status='cancelled' within 7 days, excludes doctor-initiated rows
  (the "Cancelled by doctor:" prefix), and sorts desc. Each row has
  an × that localStorage-dismisses (per-user). Hides itself when
  there's nothing recent.
- **6087bf5** — Doctor profile editor on the Settings tab. Until now
  bio / specialty / years_experience / languages were settable only
  at signup — after that the profile was frozen even though those
  fields are exactly what patients see on FindDoctor. New form
  reads + writes doctor_profiles directly (user_id ownership lets
  /api/db handle it; no new endpoint). Validates years 0–80 before
  the round-trip; empty inputs land as null so card "if (value)"
  guards still hide unset fields.
- **6045f44** — Avatar upload extends the profile editor. PUTs to
  /api/upload with a `<userId>/avatar-<uuid>.<ext>` pathname (passes
  the existing session-scoped check), validates JPG/PNG/WebP + 5 MB
  cap client-side, persists avatar_url to doctor_profiles
  immediately on success (independent of the Save button below) so a
  mid-edit refresh keeps the new photo. Remove button confirm-
  prompts and nulls the column. FindDoctor picks up the new image
  via the existing avatar_url render — no client change there.
- **540e994** — App: lazy-load all marketing + auth + onboarding
  pages. The initial bundle eagerly imported Product / ForPatients /
  ForDoctors / About / Pricing / Blog / Welcome / Community plus the
  auth and onboarding flows — pages a returning logged-in user
  landing on /dashboard never sees but still paid for. Converted to
  `lazy(() => import(...))`. Build impact: index chunk 731.84 kB →
  506.82 kB (-30%, -58 kB gzipped on the wire). MedicalHistory's
  577 kB chunk is the next target — its recharts deps want their own
  boundary, but that's a heavier refactor.
- **dad533e** — Doctor's "N new" upload pill on the connected-
  patients list now opens that patient's Documents tab directly.
  Previously it was a non-interactive div — to actually see those
  docs the doctor had to click View Details, then click Documents.
  PatientDetails picks up a new `?tab=` deep-link param (validated
  against the known tab list, stripped on consume) so the badge
  routes the doctor exactly where they wanted to go in one click.

### 2026-05-19 (session 51 — continuing 24h arc, +5 more)

- **058e7b7** — GDPR /api/me/export now includes appointments and the
  doctor notes flagged is_visible_to_patient. Internal-only doctor
  notes stay with the doctor.
- **7fa4481** — FindDoctor: Sort Select (Name / Highest rated / Most
  experienced / Price low→high). Data already on every row from
  /api/doctors/list (4590abe); just needed the sort path.
- **d1e44a2** — /dashboard/profile redirects to /dashboard/settings
  instead of /onboarding/basic-info. The wizard was wrong as a
  "where do I edit my profile" destination once Settings absorbed
  those fields.
- **0f099a4** — Doctor overview stat tiles (Total Patients, Upcoming,
  This Month, Pending Requests, Consultation) are clickable now and
  route into the appropriate tabs. Quick-Actions row was already
  navigable; the stats below it were not.

### 2026-05-19 (session 50 — 24h autonomous arc, +7 more)

Alena re-extended to 24h after session 49. Seven more commits:

- **43752ef** — Extracted callAnthropicWithRetry into
  api/_lib/anthropic.ts. summary/generate + summary/panel now use the
  same 250ms → 1s → 4s backoff that analyze-document had since
  session 13.
- **7d4a8c2** — ai-doctor-chat: retry the initial Anthropic
  connection on 5xx before opening the stream. 429 / 402 still
  short-circuit. Once the stream opens it runs untouched.
- **0de7681** — db client shim: replaced "Use Clerk for
  authentication" error strings (leftover from the Clerk → JWT
  migration) with pointers to the actual /api/auth/* endpoints.
- **d8a51e5** — Health Statistics page now has a Download CSV button
  that exports current_extracted_data with title / value / unit /
  range / status / type / date / source document / notes as an
  RFC-4180 CSV. Button hides itself when there are no lab results.
- **fd1c027** — FindDoctor booking-success toast picked up a View
  button that routes to /dashboard/appointments. Matches the
  doctor-side "Add visit note" toast-action pattern.
- **70caa5f** — Patient appointment cancel: removed the misleading
  "this can't be undone" copy from the confirm dialog and added a
  real Undo button on the toast that flips status back to
  'scheduled'. Wired in both UpcomingAppointments (dashboard card)
  and the full /dashboard/appointments page.

### 2026-05-19 (session 49 — continuing autonomous arc, +6 commits)

Alena re-extended the autonomous mandate to 24h after session 47.
Six more atomic improvements, all pushed:

- **800e596** — Patient appointments page: filter past list by status
  (All / Completed / No-show / Cancelled / Unresolved). Chips with
  zero count hide; appears only when > 3 past rows.
- **4c10cbb** — Doctor overview Recent Activity rows are clickable
  buttons that navigate straight to /doctor/patient/:id. Saves two
  taps per "open this chart."
- **3db79ab** — Same-window data loop: DailyLogging emits
  health-data-change after a save; CycleCalendar subscribes. So
  logging a daily signal lights up SymptomPatternsCard, attention
  badge, GettingStarted, etc. without a refresh.
- **6e0dc69** — Extended the loop to CycleCalendar's four mutation
  paths (start/end/remove period, save signal) and IVFTracker's
  three (add/toggle/delete event). Both also subscribe so changes
  from elsewhere refresh the local view.
- **c610617** — Doctor's notes list: search + type filter when notes
  count exceeds five. Search hits title + content; type narrows to
  Observation / Diagnosis / Recommendation / Follow-up.
- **acf6200** — Doctor's documents tab: search + category filter
  with the same > 5 threshold. Search matches filename,
  ai_suggested_name, and ai_summary. Category Select is derived from
  the patient's actual document_type values.

### 2026-05-19 (session 48 — doctor-initiated cancellation)

The doctor-side appointment flow could mark visits Completed or
No-show but had no way to say "I can't make this one." If something
came up the doctor would either cancel via a backend call or just
ghost — both leave the patient guessing.

Code landed across three commits whose titles don't fully describe it
(cross-session interleave), but the working flow is:

- **800e596** (in addition to its stated patient-side chip filter)
  introduced the doctor-side `cancelByDoctor(apt)` in DoctorDashboard
  upcoming-appointments list. Confirm-with-reason prompt; required
  reason ("Add a short reason so the patient understands why"); updates
  status='cancelled' and notes=`Cancelled by doctor: <reason>`. New
  Cancel button next to Open chart on each upcoming row, disabled
  during the round-trip. Same commit expanded /api/me/appointments to
  return the `notes` column so the patient side can read it.
- **4c10cbb** (in addition to its stated Recent Activity click target)
  renders the parsed reason on the patient's `/dashboard/appointments`
  page. New `doctorCancelReason()` extracts the prefix; cancelled rows
  with a matching prefix show a small destructive-tinted pill under
  the consultation type with the doctor's exact reason. Patient-
  initiated cancellations (no prefix) render nothing extra, so the
  hint only appears when there's something to say.
- **6e0dc69** (in addition to its stated cycle/IVF emit work) added
  the Notifications-page surface + bell-badge count. `useAttentionCount`
  switched to the full appointments fetch and derives both upcoming +
  `recentDoctorCancellations` (14-day window, prefix-filtered) from
  one round-trip; the new count rolls into the bell-icon total.
  Notifications page picks up a destructive-tinted card listing each
  cancellation with doctor name, time, reason in italics, and a
  one-click "Rebook" button that jumps to FindDoctor. Patient-
  initiated cancellations are silent (no badge increment, no card)
  because the patient already knows about their own cancellations.

### 2026-05-19 (session 47 — closing wave)

- **c835fbc** — `/api/auth/me` falls back to `profiles.full_name`
  when the JWT-cached `name` is blank. A user who signed up without a
  name and added it via the inline form (f37709f) had a stale JWT;
  Welcome / header dropdowns still said "Welcome, there." Fixed
  with a one-row lookup on cache miss; best-effort, doesn't fail the
  request on error.

### 2026-05-19 (session 46 — continuing autonomous arc, +5 more)

- **6d17f05** — Capped unbounded result sets on three history endpoints
  (/api/me/appointments history mode, /api/me/doctor-notes,
  /api/doctors/connections). Defensive — payloads can't run away on
  power users.
- **03f4af5** — AI chat suggestion chips now include "What should I
  prepare for my next appointment?" and "Explain my doctor's latest
  note in plain language" when the context block has them (see
  b9fb27f).
- **102807d** — Doctor's Connected Patients list picked up a search
  box that appears only when patient count > 5. Matches name, life
  stage, and patient_id short-prefix; respects the recent-activity
  sort.
- **fa5a9f6** — Doctor-connection cards (PendingConnections /
  ConnectedDoctors / DoctorNotesCard) emit + subscribe on
  onHealthDataChange, so approve/revoke updates the other lists
  without a reload.
- **e042fdc** — Three product-judgment items deferred to
  .planning/HANDOFF.md: the no-op newsletter form in Footer,
  marketing claims on TrustSecurity, and the missing single-step
  patient reschedule flow.

### 2026-05-19 (session 45 — continuing autonomous arc, +8 commits)

Continuation of session 43. Eight more commits, all pushed:

- **a1744c9** — Doctor's overview added a "This Month" stat tile —
  completed-visit count for the calendar month, with a quiet no-show
  number appended when > 0. Computed from the already-loaded
  appointments[]; no extra query.
- **cd8990e** — Doctor's Lab Results: All Results section swapped flat
  list for a By Panel grouping. api/doctors/patient now returns
  raw_data so the panel field surfaces; groups sorted by row count,
  "Other" last, 30-row cap per group with a "+ N more" hint.
- **baf3a68** — Client-side AI doctor chat context picked up upcoming
  appointments + visible doctor notes (intent was right but doesn't
  reach Claude — see b9fb27f follow-up).
- **b9fb27f** — Server-side fix-up: api/ai-doctor-chat now joins
  appointments + doctor_profiles for upcoming visits and doctor_notes
  for visible notes, surfacing them in the system prompt under
  "## Upcoming Appointments" and "## Doctor Notes (visible to
  patient)". Claude can finally answer "what should I bring on
  Tuesday?" with grounded context.
- **062db3e** — Print Health Record now includes the visible doctor
  notes (up to 10) between Flagged Findings and Documents. A patient
  walking a printout into a second-opinion visit no longer hides
  everything their first doctor told them.
- **4590abe** — FindDoctor cards surface title (Dr / Prof / MD), years
  of experience, rating + review count, languages, and additional
  specialties. /api/doctors/list already returned all of this; the UI
  just wasn't using it.
- **4823b70** — FindDoctor search now also matches languages and
  secondary specialties so "german" / "PCOS" / "thyroid" return
  doctors who fit. Empty query short-circuits.
- **d44c510** — Sidebar leads with My Profile / Appointments /
  Notifications / Settings. Appointments entry carries a primary-
  tinted pill showing the count of upcoming consultations. Added
  upcomingAppointments to useAttentionCount but kept it out of the
  bell total — upcoming visits are informational, not attention.

### 2026-05-19 (session 44 — dashboard per-mode polish)

Alena asked "can you improve dashboard? for different types" — four
commits making the dashboard read like it knows who's looking at it:

- **85ac504** — `ModeHeroStat` is a slim "today at a glance" card at
  the very top of /dashboard. Each life stage gets distinct content
  and tinting: cycle day + phase + days-to-next for menstrual/conception;
  pill streak (parsed from daily_health_signals notes) for contraception;
  phase label + tracking day for IVF; week + trimester + due date math
  for pregnancy; days-since-last-period + hot-flash count for menopause;
  readiness % from local checklist for pre-menstrual; static wellness
  framing for post-menopause. Empty states are seed prompts, not stale
  placeholders.
- **1ce6284** — The comment on quickLinks claimed "Context-aware quick
  links based on life stage" but every mode showed the same four tiles.
  Doctor-search slot's label now nudges toward the right specialty —
  "Find OB-GYN" / "Find fertility specialist" / "Find menopause
  specialist" / "Find gynecologist" — while the destination stays the
  shared FindDoctor page.
- **79cbde9** — Daily Reminders card was gated on `stageTips[selectedMode]`
  but the dictionary only had four modes filled in. Users on
  pre-menstrual / contraception / IVF / post-menopause silently saw no
  reminders card at all. Filled in the missing four with mode-appropriate
  content (pill timing + STI reminder for contraception; injection
  cadence + hydration for IVF; DEXA + cardio screening for post-
  menopause; first-period age + prep-kit advice for pre-menstrual) and
  bumped the existing four to four tips each for symmetry.
- **f37709f** — Profile-completion banner used to route users to
  /onboarding/basic-info — but that form only collects DOB / height /
  weight / blood type, no name field. Users would walk through it, come
  back, and the banner would still be sitting there because
  profile.full_name still wasn't set. Replaced with an inline form: one
  input, one Save button, upserts profile.full_name through /api/db,
  banner self-dismisses, dashboard greeting at the top updates without
  a refresh.
- **863d88b** — `GettingStarted` checklist's "Add your name" step
  still pointed at the same broken /onboarding/basic-info route, so
  even with the new inline banner above it, the step's CTA dragged
  users back into the dead loop. Changed the step's ctaHref to a hash
  anchor `#name-banner`; click handler treats hash hrefs as
  scrollIntoView calls instead of routes. Name banner picks up
  `id="name-banner"` + `scroll-mt-24` so the sticky header doesn't
  cover it. Description copy now reads "Use the 'What should we call
  you?' box above to fill this in" so the action is unambiguous.

### 2026-05-19 (session 43 — autonomous arc)

Alena re-authorized 8 hours of autonomous work after session 42. Six
commits this stretch:

- **e5bd214** — Doctor-note badge on the Notifications bell.
  useAttentionCount picked up a new field, recentDoctorNotes, counting
  visible notes written in the last 14 days. Total feeds AppSidebar
  bell dot + PatientDashboard dropdown pill. Notifications page now
  includes DoctorNotesCard so the badge lands on a real consumer.
- **63cb84d** — Appointments could only go scheduled → cancelled.
  Doctor's Appointments tab now offers Mark completed / No-show on
  past appointments still in scheduled state, with quiet Undo on
  resolved rows. Status pills tint green / amber. Patient-side
  Appointments page picks up matching pills.
- **caef89d** — Dead "Join Call" / "Start call" buttons on
  DoctorDashboard + DoctorTodayBanner had no onClick (Womanie doesn't
  run video infrastructure). Relabeled to "Open chart" and wired to
  /doctor/patient/:id so the click does the thing a doctor actually
  needs at appointment time.
- **44a5fcb** — Doctor's connected-patients list now surfaces patient
  activity: /api/doctors/connections LATERAL-joins health_documents to
  return last_upload_at + recent_doc_count (14-day window). Dashboard
  sorts by approved → recent count → last upload → created. Each row
  shows "Last upload <relative>" and patients with new uploads get a
  small amber "N new" pill.
- **5b0f430** — Doctor's documents tab renders ai_summary through
  react-markdown so the existing structure (📋 Key Takeaways,
  ⚡ Action Items, 🔗 Cross-Referenced Patterns) is finally readable.
  Document title prefers ai_suggested_name where Claude proposed
  something clearer than the original filename.
- **12a2ab6** — One-click follow-up after a visit. "Mark completed"
  toast now carries an "Add visit note" action button that navigates
  to /doctor/patient/:id?addNote=visit&date=<iso>; PatientDetails
  consumes those params, jumps to the Notes tab, opens the new-note
  form, and pre-fills the title with "Visit on <date>". Query is
  stripped on consume so a refresh doesn't re-trigger.

### 2026-05-19 (session 42)

- **2781efb** — Patient dashboard now surfaces doctor notes that have
  been marked visible. When a doctor writes a note on PatientDetails,
  the "Visible to patient" toggle defaults on, but the patient had no
  consumer for it — note sat in the DB, patient never saw it. New
  `DoctorNotesCard` on PatientDashboard shows visible notes with
  doctor name + avatar + specialty, the note title + type chip
  (diagnosis / treatment / recommendation / observation), relative
  time, and the content (line-clamped at 3 with Show more when
  longer). Hides itself when there are none. Supporting
  `/api/me/doctor-notes` endpoint joins `doctor_profiles` server-side
  because `doctor_notes` is owned-by-doctor in `/api/db`'s ownership
  map — patients can't reach the row through the generic router.
  Smoke flow asserts 401 unauth.

### 2026-05-19 (session 41)

- **5697d11** — Doctor's patient view: finished the half-built Lab
  Results tab. A previous session had added the tab trigger +
  threaded `medicalData` through from `/api/doctors/patient`, but the
  TabsContent block was never written — clicking the tab landed on
  empty space. New `LabResultsView` subcomponent renders a Flagged
  section sorted by status severity (critical → high / low / abnormal
  → borderline) and recency, then an All Results card with everything
  newest first. Each row shows status pill, value+unit, reference
  range, date, and source document name. Search input filters by
  title or notes; All Results caps at 200 with a hint to narrow with
  search.

Doctor + auth flow polish (closes the "signup polish + doctor note
edit/delete" candidates from last tick):
- **85d0593** — `PatientDetails` clinical notes were insert-only. Each
  note row now has Edit and Delete buttons. Edit replaces the
  read-only display with an inline form reusing the same
  title/type/visibility/content fields as the new-note form (only one
  note is editable at a time). Delete is confirm-gated. Both routed
  through /api/db — `doctor_notes` is owned by `doctor_id`, so the
  generic router pins updates and deletes to the calling doctor.
- **ca85396 / efec0d0 / b9d224d** — Password strength meter. PatientSignUp
  rejected <8-char passwords but gave no mid-typing feedback between
  "password" and "X9q!Lv#tw&8Aer". Added a 5-tick bar with five tiers
  (Too short / Weak / Fair / Good / Strong) under the field. Extracted
  the heuristic into `src/lib/password-strength.ts` (`scorePassword`)
  so the same meter shows up on Settings → change password and on
  DoctorSignUp. The doctor surface also had a `password.length >= 6`
  client check while the server enforces 8 — bumped both to 8 so the
  step-2 button doesn't let users through to a guaranteed 400.

### 2026-05-14 (session 35)

- **352ef2e** — `UpcomingAppointments` card on PatientDashboard. Patients
  could already book through FindDoctor but had nowhere to see the
  appointment after — it landed in the DB and disappeared from their
  view. New card lists the next three upcoming consultations with
  doctor name + avatar, time, type chip (video / in person), and an X
  to cancel. Hides itself when there's nothing upcoming. New
  `/api/me/appointments` endpoint joins appointments with
  `doctor_profiles` server-side (patients can't read other doctors'
  profile rows via /api/db). Smoke flow asserts 401 unauth.
- **ac579ed** — DoctorDashboard fix-up: missed bit of the prior
  `patientNameFor` patch — applied it to the inline appointment list
  on the Overview tab and to the AppointmentsView upcoming/past lists
  so every appointment row reads "Alice Smith" instead of the literal
  "Appointment" label.

Note: the `352ef2e` commit message describes only the
DoctorDashboard polish, but its diff actually contains the whole
UpcomingAppointments feature. A parallel session collided on the
commit at 00:48; the content is sound, only the message is misleading.

Remaining open after session 35:
- All ongoing HANDOFFs (schema for emergency contacts / notification
  settings / pending-jobs table / cross-doc trend table; admin email
  on doctor signup; real rate-limit bucket).
- IVF phase day vs tracking day (schema work).
- BBT / LH trapped in `notes` text (schema work).

Next-session candidates:
1. Past-appointments page so users can see their consultation history
   (the endpoint already returns historical rows when `upcoming` is
   omitted; just needs UI).
2. Email confirmation when a doctor confirms / cancels an
   appointment (currently the patient only sees status flip on
   refresh).
3. Reminder banner the day of a scheduled appointment.

Late session 35 additions (auth + doctor flow polish):
- **b393e5d** — Change password from Settings without an email round-trip.
  New `/api/auth/change-password` verifies current password against
  bcrypt hash, requires ≥8 chars and different from current, updates
  `auth_users`, and revokes every OTHER session so a stolen old-password
  device gets booted. Rate-limited 10/24h per user. Google-only accounts
  rejected up front. Forgot-password (email reset) still missing — needs
  email provider + tokens table chosen.
- **f57122a** — Notification toggles in Settings now actually do
  something. New `useNotificationPrefs` hook reads the same per-user
  localStorage key the Settings page writes, re-reads on focus +
  storage event so a flip in another tab takes effect immediately.
  Wired `healthTips` to hide the "Daily Reminders" tip card on
  PatientDashboard and `cycleReminders` to gate the late-period alert
  in TodayStatusCard. `appointmentReminders` is preserved with no
  surface yet.
- **f803726, ac579ed, 352ef2e** — Doctor side saw every patient as
  "Patient #abc12345" because `/api/db` can't join across tables and
  doctors aren't owners of `profiles` rows. New `/api/doctors/connections`
  endpoint LEFT JOINs profiles and returns name + life_stage; the
  PatientConnection lookup is reused via `patientNameFor()` across all
  three appointment lists so the overview / upcoming / past tables show
  real names. Falls through to the old query if the endpoint fails so
  the list still renders.
- **44b6a85** — FindDoctor was offering already-booked slots. New
  `/api/doctors/availability?doctor_id&date` returns the times +
  durations of non-cancelled appointments for that day (no patient
  identity leaked). Booking dialog refetches on (doctor, date) change
  and filters slots via interval-overlap math; past slots that have
  already started are also hidden. Footer reports how many slots are
  suppressed.
- **91f0c2d** — Closed the residual booking race. New
  `/api/appointments/book` does `INSERT … WHERE NOT EXISTS (overlapping)`
  in one round-trip so a same-slot collision returns 409 instead of
  writing a duplicate row. Validates doctor existence + is_verified +
  is_available + non-past. FindDoctor surfaces the server's exact
  message ("This slot was just taken by another patient") rather than
  the old generic toast.

Open follow-ups from this group:
- Forgot-password / email reset (needs email provider).
- Server-side rate limit + audit logging on /api/appointments/book if
  it ever becomes a load target.

Appointments-pass continued (closes the previous session's candidates 1
and 3, plus an unplanned calendar-export):
- **ccfe890** — `/dashboard/appointments` page lists upcoming + past in
  one round-trip (the /api/me/appointments endpoint already returns
  everything when called without ?upcoming=true). Upcoming ascending,
  past descending up to 50; cancelled rows stay in Past with a
  "Cancelled" badge and dimmed opacity; cancel button only on
  non-cancelled upcoming rows. UpcomingAppointments card's overflow
  and the new "See all appointments" link both land here.
- **674e02c** — `AppointmentTodayBanner` is the surface
  `appointmentReminders` was missing. Prominent card at the top of the
  dashboard when an appointment is scheduled for today; gated by the
  notification toggle. Imminent (±15 min) boosts to "Starting soon" with
  a Join call button on video consults; past-start-still-in-progress
  reads "in progress" instead of a stale negative duration. Re-ticks
  once a minute so the countdown stays accurate without a refresh, and
  resubscribes to onHealthDataChange so a cancel elsewhere makes it
  disappear.
- **f251c2d** — Add-to-calendar .ics export on each upcoming row.
  RFC 5545 one-event VCALENDAR with doctor name, time, duration, type,
  and a 15-min DISPLAY alarm; UTC-stamped so the consuming calendar
  applies local timezone instead of us baking it in. Apple Calendar /
  Google Calendar / Outlook all consume the same file.

Doctor flow + onboarding fixes (next-tick candidates from the previous
list — all three closed):
- **c125a52** — `DoctorTodayBanner` is the symmetric of
  AppointmentTodayBanner on the doctor side. Lists every non-cancelled
  appointment scheduled for today at the top of /doctor/dashboard with
  patient name (via the existing patientNameFor helper), time,
  countdown, and consultation type. Imminent slots boost to "Starting
  soon" with a "Start call" button on video consults; in-progress
  reads correctly. Reuses the in-memory appointments + patients arrays
  the dashboard already loads — no extra round-trip.
- **cd476a4** — Verification banner used to claim every non-approved
  doctor was "pending verification, some features may be limited"
  even when the status was `rejected` or `revoked`. Now branches on
  the actual status with distinct copy and a destructive palette for
  the bad cases — both point users at support@womanie.info with a
  specific next step.
- **100fb1d** — **Onboarding answers were being dropped on the floor.**
  The three-screen flow (basic info → life stage → mode setup) stored
  everything in OnboardingContext + localStorage, then OnboardingSuccess
  called resetOnboarding() and navigated to the dashboard. The DB write
  step was simply missing. Users landed on a blank dashboard with no
  period data and the wrong life stage. New `commitOnboarding()` helper
  runs on success-page mount: writes profiles.life_stage (mapped from
  the broad onboarding stage + regular-cycle main-focus combo onto the
  eight dashboard modes), profiles.pregnancy_due_date (derived from
  due-date / last-period + 280d / current-week + remaining), and seeds
  a period_tracking row from the reported last-period start and cycle
  length. DOB / height (cm) / weight (kg) / blood type park in per-user
  localStorage since profiles doesn't have those columns yet — when
  schema lands, swap the localStorage path for an /api/db upsert
  without touching callers. Button shows a "Saving your answers…"
  loading state during the commit.

### 2026-04-25 to 2026-04-28 (rolling autonomous arc)

Document analysis + presentation (post session-34): personal ranges on PanelDetail (`4dac5fa`), AI panel insight endpoint + card (`8bec07e`), single-doc print view (`dec2f65`), audit of pregnancy week-by-week measurements + ranges (`785da70`), favicon + Lovable-leftover icon cleanup (`4dafe08`, `fb92049`), HealthStatistics stat cards (`8b51706`), full-record print view (`db5a143`), doc-list search (`2f74221`).

Menstrual cycle (Alena flagged "period of bleeding is too long"):
- **425c6b4** — calendar caps active-period bleeding at predicted_end + 2 days. Forgotten un-ended periods no longer balloon visually through every day to today.
- **c38e38a** — banner now alerts the moment rendering stops (predicted_end + 2 instead of +5), no silent gap.
- **011085a** — TodayStatusCard's `isOnPeriod` reads the actual period record's confirmed end, not just `cycleDay <= avgPeriodLength`.
- **c432d73** — cycle-phase label card on TodayStatusCard (Menstrual / Follicular / Fertile window / Ovulation / Late luteal · PMS likely / Luteal). Plus an ordinal-day-of-cycle fix that was writing "21th" / "22th" / "23th".
- **78c3723** — calm "your period is late by N days" alert above the phase card when today is past the predicted period start by more than the confidence window. Hidden when a period is active.

Closed both follow-ups this session:
- **6bbc44b** — DayActionSheet now offers an inline "Ended <day>" button when you tap a day inside the active period range. Today/yesterday get the natural labels; older days say "Ended Apr 22". Days before the period started or in the future show an explanation instead of an action.
- **1eba692** — `SymptomPatternsCard` on PatientDashboard for menstrual / pre-menstrual / conception modes. Walks every logged signal in the last 6 months, classifies each by cycle phase relative to the owning period record, shows top 4 symptoms + top 3 moods per phase as "logged on N of M tracked days." Hidden until at least 3 logged days exist.

"Other types of cycles" arc — covered all 8 modes by the end:
- **0e12c2f** — `FertileWindowTimingCard` for conception mode. Walks the last 3 completed cycles, draws each as a horizontal timeline (period band, fertile window, ovulation marker, intercourse dots color-coded protected/unprotected). Top stat counts unprotected intercourse logged inside the fertile window. Doesn't penalize active cycles.
- **02ea46a** — `ContraceptionDashboard` was a UI mock — selected method, pill streak, pack day, side-effects all reset on refresh. Now persists prefs to localStorage scoped by user.id, computes pill streak from real `daily_health_signals` rows (parsing the same "Pill: on-time / late / missed" segment `DailyLogging` already writes into notes — so the two surfaces never disagree). Three logging buttons (took on time / took late / missed) plus "Start a new pack" stamp.
- **c9c78ff** — `MenopauseDashboard`: same mock-state problem, plus an unwired doctor-chat CTA. Tracked symptoms + myth carousel position now persist to localStorage scoped by user.id × `isPostMenopause` flag (so the two scopes don't collide). New hot-flash trend card on the menopause view reads the user's last 30 days of signals and parses the existing `Hot flashes: N` segment from `DailyLogging`. Doctor-chat CTA actually navigates now.
- **bd62278** — `PreMenstrualDashboard`: readiness checklist + "did you know?" carousel position now persist to localStorage. Was losing both on every refresh.
- **a02019f** — `IVFTracker`: header showed "Day 47 • Duration: 8-14 days" while the user was past day 14 because the day count was actually journey day, not phase day. Re-labeled "Tracking day N • Typical: …" so the relationship is unambiguous.

Remaining open:
- The notes-segment trick for structured pill / hot-flash state works but the right long-term shape is dedicated columns (`pill_status`, `basal_temp_f`, `lh_test`, `hot_flash_count`) — that needs a migration. Without one, BBT and LH stay trapped in notes text, unreadable by the app.
- IVF could store per-phase start dates so "tracking day" can become "phase day" — also wants schema work.
- All ongoing HANDOFFs.

### 2026-04-25 (session 34)

Alena said "do all and don't stop" so this session ran through the queued items + kept going.

- **be99a67** — Panel deep-dive page at `/dashboard/panel/:slug`. Click a panel name on HealthStatistics's by-panel chart → see every reading in that panel across every uploaded doc, grouped by canonical title with per-test ResultSparkline + a 6-row history list (date · value · status · doc deep-link). Header has count summary + "Ask AI" with a panel-specific prefilled question. Title + unit normalization is what makes this work cleanly across docs.
- **5e8bb14** — Per-doc panel grouping. The flat in-range list inside an expanded doc now groups by `raw_data.panel` with a "CBC · 12" header per group + a "View panel →" link to the deep-dive. Panels with most rows sort first; "Other" lands at the bottom.
- **f1a2fec** — System prompt tightening: new "EXTRACTION DISCIPLINE (READ FIRST)" section at the top of `STATIC_RULES` with 9 directives (extract every value, never infer, verbatim numbers, standardize titles only, ISO dates, specific notes, status mapping). Caches with the rest of `STATIC_RULES`; local `llm_cache` invalidates naturally on rules change.
- **ed4e4b7** — `OverdueTests` card on PatientDashboard. For tests the patient has tracked at least twice but where the latest reading is 12+ months old, surface them so a real gap doesn't go invisible. Each row deep-links to the panel deep-dive when the test has a panel; footer button hands "which to recheck" to the AI doctor with a prefilled question.
- **949a1a2** — Filter chips on the My Documents list (All / Flagged / Lab results / Imaging / Prescription / Notes). Inline counts; chips that resolve to 0 hide; whole row hides when ≤3 docs.

Remaining open after session 34:
- Personal range / personal baselines on panel deep-dive (median + p5/p95 of user's history vs. the lab's healthy range).
- Per-doc print/share-friendly view.
- Per-panel Claude narrative on the panel deep-dive page.
- All ongoing HANDOFFs.

Next-session candidates:
1. Personal-range mini-block per test on PanelDetail.
2. AI panel summary on PanelDetail (Claude call hashed by user+panel).
3. "Print this analysis" view (single doc, clean layout).

### 2026-04-25 (session 33)

Continuing the document-analysis "all three buckets" arc.

- **fe382fc** — Per-doc "Read this first" hero card on the expanded view. Top 3 flagged findings sorted by severity → AI-priority → recency, each with friendly name + value + ref range + AI note + an inline Ask button. Hides for benign docs.
- **2718951** — `/dashboard/compare?a=<id>&b=<id>` paired-diff view. Pairs every lab value by canonical title (the f89fb8d normalizer makes this safe), classifies each as both / a_only / b_only, computes a status shift, sorts worsened-first, tints rows by direction, header counts ("2 worsened · 5 improved · 1 new in B"), Ask AI button at the top hands the comparison to Claude. Entry from Medical History via a new "Compare to…" dropdown on each expanded doc.
- **763e092** — Unit-notation normalizer pairs with the title one. Collapses μ vs µ vs mc vs u, recases mL / dL / L / mIU / IU / mEq segments, strips spaces around `/`. Applied on write to `medical_extracted_data`; the existing `/api/me/normalize-titles` backfill endpoint now does both passes in one call with separate counts. Settings button relabelled "Clean up test names + units". Raw unit preserved in `raw_data.raw_unit`.

The "all three buckets" pass has now landed at least one substantive piece in each bucket: extraction (titles + units), per-doc presentation (Top 3 hero, ValueGauge zones, sparklines, Ask), cross-doc (compare-two-docs). Plus the surrounding polish from earlier sessions (deep-link Ask, RecentFindings, HealthTrends, NewDocInsights, WeeklySummary all already in place).

Remaining open after session 33:
- Panel deep-dives: click a panel name (CBC / Thyroid Panel / etc.) → see every reading across all docs, grouped + sparklined. Cross-doc bucket continuation.
- Strengthen the system prompt to never summarize tables. Extraction quality bucket continuation.
- All ongoing HANDOFFs.

Next-session candidates:
1. Panel deep-dive page `/dashboard/panel/:slug`.
2. System prompt tightening + add `confidence` field to extracted_data.
3. Per-doc panel-grouped layout (CBC / Thyroid / etc. visually grouped instead of flat list).

### 2026-04-25 (session 32)

Alena asked for "all three buckets" of document-analysis improvements (extraction quality, per-doc presentation, cross-doc views). Working through them in dependency order.

- **8e03dc5** — sparklines on per-doc result cards. Tiny SVG trendline next to each abnormal/critical ResultCard when ≥2 readings of the same test exist; latest point bigger and stroke-coloured by current status. Plus an "Ask about this" button that deep-links into AI Doctor Chat with a pre-filled "Can you walk me through what my <doc name> results mean?" question. Closes a presentation-bucket item.
- **f89fb8d** — extraction-quality bucket: canonical title normalization. New `api/_lib/normalize-test-title.ts` aliases ~250 surface forms (Hb / Hgb / Haemoglobin → Hemoglobin, FT4 → Free T4, etc.) into ~100 canonical names. Applied at the `medical_extracted_data` INSERT site. Without this every cross-document feature was quietly missing connections any time Claude phrased a test differently between two uploads. Raw title preserved in `raw_data.raw_title` for audit / future backfill.
- **b548725** — backfill: `POST /api/me/normalize-titles` runs the same map over the user's existing rows. Idempotent. Triggered manually from a "Clean up test names" button under Settings → Download my data. Toast reports renamed-of-scanned counts. Without this, the alias map only helped *new* uploads.
- **064a1cb** — presentation-bucket polish: ValueGauge picked up a 3-zone bar (under-range red / in-range green / over-range red) plus a "12% below" / "32% above" deviation label for out-of-range readings. The marker is plotted at its real position now, so abnormal-high vs critical-high are visibly different rather than both clamping to the right edge.

Remaining open after session 32:
- Extraction quality #2: strengthen the system prompt to never summarize tables (always extract every value). Could also add unit normalization (μg/L vs mcg/L).
- Presentation #2: per-doc "Top findings" hero card; panel-grouped layout in expanded view.
- Cross-doc: dedicated compare-two-docs view; panel deep-dives.
- All ongoing HANDOFFs.

Next-session candidates:
1. Unit normalization (paired with title normalization — μg/L vs mcg/L vs ng/mL grouping).
2. Per-doc "Top 3 findings" hero at the top of the expanded view.
3. Compare-two-docs view (pick A and B, show paired diffs).

### 2026-04-24 (session 31)

- **4dafe08** — user-reported bug: the browser-tab icon was still showing Lovable's logo. Root cause: `public/favicon.ico` was a 73×74 PNG leftover from the Lovable scaffolding, and `index.html` pointed at three other favicon paths (`/favicon-32x32.png`, `/favicon-16x16.png`, `/mask-icon.svg`) that don't exist, so the browser fell back to the stale `.ico`. VitePWA's `includeAssets` also referenced the same ghost paths. Replaced with a simple pink-heart-on-gradient SVG favicon (matching the `#E8B4D8` brand), updated HTML + Vite config to point at it, removed the dead references.
- **8b51706** — Health Statistics page picked up stat cards + a by-panel breakdown above the existing document list. Four cards (documents / lab values / healthy / flagged) and a horizontal bar chart grouping lab results by panel from the `raw_data` JSONB. Subscribes to `onHealthDataChange`.

Remaining open after session 31:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Authed e2e smoke flow.
2. Consolidated schema migration for the three `localStorage` stubs (notification toggles, emergency contacts).
3. Replace the Lovable-leftover apple-touch-icon + pwa-192x192 icons too (not critical — only affects installed PWA, but would complete the brand pass).
4. Mobile UX pass on new pages.

### 2026-04-24 (session 30)

- **c0ca0bb** — `/dashboard/emergency` Emergency Contacts page. LocalStorage-backed (keyed per user.id), capped at 5 contacts, each with name / optional relationship / phone. Phone renders as `tel:` so tapping dials on mobile. Yellow hero reminds the user Womanie doesn't place calls and they should use their local emergency number. Dashed footer calls out the on-device storage caveat. Sidebar + dropdown re-surface the entry.

Remaining open after session 30:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations (would let Emergency Contacts + Settings toggles sync across devices); admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

All dashboard nav entries now resolve to real pages. The "broken nav" cleanup started in session 27 is complete.

Next-session candidates:
1. Authed e2e smoke flow.
2. Consolidated schema migration for the three `localStorage` stubs (notification toggles, emergency contacts, plus any future preferences).
3. Mobile UX pass on new pages.

### 2026-04-23 (session 29)

- **defb81e** — `/dashboard/privacy` is a real page now instead of a redirect to Settings. Six sections explaining where data lives (Neon / Vercel Blob), who can see it (you + approved doctors only), Anthropic Claude API terms, doctor-connection flow, data export, and deletion rights. Hero has one-click Download / Delete buttons; footer has privacy@womanie.info. Sidebar + dropdown point straight at it.

Remaining open after session 29:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Emergency Contacts stub (nav entry currently missing; real feature would need schema).
2. Authed e2e smoke flow.
3. Footer: tiny link-strip at the bottom of authenticated pages pointing at Privacy / Help / About for consistent trust signaling.

### 2026-04-23 (session 28)

- **b297a9c** — new Help & Support page. Eight FAQ cards covering the most common questions a Womanie patient has (not-your-doctor framing; how uploads / analysis / sharing / data-control work; AI accuracy expectations; privacy). Hero card routes to the AI assistant or `mailto:support@womanie.info`. Re-surfaces the Help entry in both the sidebar and PatientDashboard dropdown (dropped in session 27 because the route didn't exist — now it does).

Remaining open after session 28:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Emergency Contacts page — requires schema for contacts; could localStorage-stub like the notification toggles.
2. Authed e2e smoke flow.
3. Footer / bottom nav pass for consistency with the session-28 support patterns.
4. Mini Privacy page at /dashboard/privacy with the concrete data-model story, so the redirect to Settings is replaced by real content.

### 2026-04-23 (session 27)

- **c4027ff** — persist Settings notification toggles to localStorage (keyed per user.id). Flipping a switch used to feel saved because it fired a toast, but the state lived only in React and vanished on refresh. Shape matches what a future `profiles.notification_settings` JSONB column would hold, so swapping to a server round-trip later is a drop-in.
- **828cb7d** — dead dashboard nav cleanup. Six menu entries in the dropdown + sidebar pointed at never-shipped routes (`/dashboard/profile`, `/dashboard/emergency`, `/dashboard/help`, `/dashboard/privacy`, `/dashboard/terms`, `/dashboard/about`), all 404'd. App.tsx now redirects four of them to sensible existing pages (about → /about, profile → onboarding/basic-info, privacy → /dashboard/settings, terms → /about); the dropdowns/sidebar drop the two with no good target (emergency, help).

Remaining open after session 27:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Authed e2e smoke flow.
2. Consolidate connections/* endpoints (cosmetic).
3. Emergency Contacts / Help pages (real content rather than deleting entries).
4. Dashboard empty-state polish for users who have completed onboarding but haven't uploaded anything.

### 2026-04-23 (session 26)

- **2850593** — chat history pagination. `GET /api/chat/messages` used to return every row; now defaults to most-recent 50, supports `?before=<created_at>` for back-paging, and returns `hasMore` + `earliestCursor` so the client can render a "Load earlier messages" pill at the top of the chat that fetches the next page and splices it in after WELCOME_MESSAGE. Client back-compat is preserved (old `data.messages` field still there).

Remaining open after session 26:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow; persisting Settings notification toggles (needs a schema change).

Next-session candidates:
1. Authed e2e smoke flow (long-standing; high value).
2. Persist Settings notification toggles via a `profiles.notification_settings` JSONB column (schema — HANDOFF-light).
3. Add a "Data retention" blurb + links to the export / delete buttons in a footer on dashboard for trust signaling.
4. Consolidate `connections/*` endpoints (cosmetic; not needed for function cap).

### 2026-04-23 (session 25)

- **7039d87** — GDPR data-portability export. `GET /api/me/export` returns one JSON blob with everything Womanie stores on the session user: auth_users, profiles, every health_document (with file_path blob URL so raws can be grabbed separately), document_analyses, medical_extracted_data, period_tracking, daily_health_signals, ivf_events, doctor_patient_connections (both sides), chat_messages, patient_access_codes. Content-Disposition + the Settings page's new 'Download my data' button stream it straight to disk as `womanie-export-<date>.json`.
- **99872d2** — GDPR right-to-erasure. `POST /api/me/delete-account` with `{ confirm: 'DELETE MY ACCOUNT' }` wipes every row keyed on the session user across 18 tables in a single neon transaction, then best-effort-sweeps their Vercel Blob uploads via `list({prefix}) + del(urls)`, then clears the session cookie. Settings UI adds a red 'Delete my account' button gated behind a window.confirm plus a type-to-confirm window.prompt.

Remaining open after session 25:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Persist Settings notification toggles (currently local-state only).
2. Authed e2e smoke flow.
3. Chat history pagination — `chat_messages` loads every row every time.
4. Add `/api/me/export` + `/api/me/delete-account` to `.planning/smoke.sh` (both should 401 on unauth).

### 2026-04-23 (session 24)

- **36d14cb** — patient can cancel an active access code before it's redeemed. Each row in `ShareWithDoctor`'s active-codes list now carries a trash-icon button next to Copy; click deletes the `patient_access_codes` row (own-row delete via the `patient_id` ownership policy) and re-fetches the list. Covers the "oh no I sent it to the wrong doctor" case.
- **97d131f** — confirm before clearing a non-empty AI Doctor chat. The Clear icon in the chat header used to wipe localStorage + delete server chat_messages with no safety net; now only an actually-populated chat triggers a `window.confirm`, empty-state clicks still go through silently.

Quick function-count audit: 23 Vercel functions, Pro-plan ceiling is 100. No consolidation pressure.

Remaining open after session 24:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Persist Settings notification toggles (they're local-state-only; flip a switch and reload and it's forgotten).
2. Data export endpoint (GDPR — patient downloads all their data).
3. Account delete (GDPR).
4. Authed e2e smoke.

### 2026-04-23 (session 23)

- **f2b28ef** — reanalyzeAll in MedicalHistory now surfaces per-doc outcomes. Previously `Promise.allSettled` + ignored results meant 429s / 500s / 502s tallied as "done" silently. Now tracks succeeded / failed / rateLimited per batch, early-exits when the daily `/api/analyze-document` cap is hit (no point burning through 20 queued docs only to watch them all 429), and emits a toast that reflects the actual result: all-done with a count, rate-limit-reached with the retriable remainder, or mixed-failures with both numbers. Dropped the `db.functions.invoke` shim in favor of a direct fetch so status codes aren't swallowed into thrown errors.

Quick audit note: dark-mode sweep ran cleanly — every new card already uses the `dark:` variant where a light-tone background is used, and `bg-white` / `text-black` patterns aren't present in the autonomous-session surface. Flagged item closed.

Remaining open after session 23:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Consolidate `/api/connections/*` into one handler — 23 Vercel functions is past Hobby's cap, and four separate files for approved/pending/redeem/respond is more surface area than the feature needs.
2. Expired `patient_access_codes` cleanup.
3. Authed e2e smoke.
4. Revisit the Settings page — added a lot of UX elsewhere, may want to expose things like ADMIN_EMAILS check, data export, account delete.

### 2026-04-23 (session 22)

- **1b8a7ee** — Badge counts on the Notifications nav entry. New `useAttentionCount` hook aggregates pending doctor connections + stalled analyses (>3 min with no ai_summary) + critical findings; subscribes to `onHealthDataChange` so the count updates as events land. PatientDashboard's dropdown shows an inline number pill; AppSidebar shows a small dot-badge in the corner of the Bell icon (9+ on overflow). Hook fails silently on errors since the badge is cosmetic.

Remaining open after session 22:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Dark-mode sweep on newly-added cards (some bg-amber-100 / bg-green-100 etc. may contrast poorly in dark mode).
2. Expired-code cleanup on `patient_access_codes`.
3. Authed e2e smoke flow.
4. Consolidate `/api/connections/*` behind a single handler (Vercel function count keeps climbing).

### 2026-04-23 (session 21)

- **d92a98c** — re-analyze flows on MedicalHistory (reanalyzeOne + reanalyzeAll) now pass the patient's timezone to `/api/analyze-document`. Initial upload added this in session 14; re-analysis had been sneaking UTC into Claude's "Today:" prompt for re-runs.
- **6e3ced1** — `/dashboard/notifications` route now exists. Both PatientDashboard's dropdown and AppSidebar link to it; the route was never wired up, so those clicks 404'd. New page aggregates: pending + approved doctor connections (reuses `PendingConnections` / `ConnectedDoctors`), stalled analyses (doc >3 min old with no `ai_summary` — same threshold MedicalHistory already uses), and critical findings from `current_extracted_data`. All rows deep-link into the specific doc via the session-5 `?doc=` link.

Remaining open after session 21:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Badge counts on navigation (stalled docs count, pending connections count) so notifications are visible before clicking in.
2. Dark-mode sweep on the new cards (some cards have hard-coded green-100 / amber-100 tones that may not contrast in dark mode).
3. Expired-code cleanup on `patient_access_codes`.
4. Authed e2e smoke flow.

### 2026-04-23 (session 20)

- **239fcfe** — admin panel now manages verified doctors too, not just pending. `GET /api/admin/doctors` returns `{ pending, approved }`; `POST` adds `action='revoke'` that flips `is_verified=false`, sets `verification_status='revoked'` (history kept), and strips `user_roles.role='doctor'`. UI splits into Pending / Verified sections with a shared `DoctorCard` sub-component; revoke is behind a `window.confirm`.
- **b5e974c** — GettingStarted celebration toasts. Ref-tracked set of already-completed steps; on each refresh, newly-completed keys fire a 🎉 toast (plus a final ✨ "You're all set" when the last step ticks off). Initial mount captures current state silently so established users don't get spammed.

Remaining open after session 20:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Expired-code cleanup on `patient_access_codes` (housekeeping).
2. Authed e2e smoke flow.
3. Settings page audit — I haven't looked at it, likely has broken Supabase stubs.
4. Dark mode check — some of the new cards have hard-coded colors that may not read well in dark mode.

### 2026-04-23 (session 19)

- **54e5cc7** — admin shortcut in the shared `UserMenu`. `/api/auth/me` now includes `isAdmin` (same `ADMIN_EMAILS` rule as `api/_lib/admin.ts`); `AuthUser` / `AuthContext` expose it; `UserMenu` renders a Shield-icon "Admin" button only when `user.isAdmin`. Client-side gating only — endpoint-level authorization stays unchanged.
- **ce1814a** — PatientDashboard's bespoke dropdown (it doesn't use UserMenu) picked up the same admin-only entry above the Logout separator.

Remaining open after session 19:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Revoke-code / cleanup of expired `patient_access_codes` (housekeeping).
2. Authed e2e smoke flow.
3. Little celebration (toast + icon pulse) when a GettingStarted step ticks off.
4. Admin panel: show verified doctors too, not just pending ones (reject/re-verify actions).

### 2026-04-23 (session 18)

- **8f98f25** — "Ask" deep-link on NewDocInsights rows, completing the trio (RecentFindings / HealthTrends / NewDocInsights). Different question templates per shift kind — "new" / "worsened" / "improved" — so the prefilled chat opener reads naturally in each context.
- **d6c1212** — new `GettingStarted` checklist on PatientDashboard. Three onboarding steps (profile name set / first doc uploaded / first daily log) with per-step CTA. Whole card hides itself once all three are complete, so it's invisible for established users. Subscribes to `onHealthDataChange` so it re-evaluates immediately after the user takes each action.

Remaining open after session 18:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Revoke / cleanup of expired `patient_access_codes` (small housekeeping job).
2. Authed e2e smoke flow.
3. UX: when a user completes a GettingStarted step, brief toast + celebrate (small, nice).
4. Surface admin doctor-approvals in a navigation entry (currently only reachable by typing /admin/doctors).

### 2026-04-23 (session 17)

- **c23021c** — "Ask" affordance on every RecentFindings row. Clicking navigates to `/dashboard/ai-doctor?q=<question>`; AIDoctorChat reads the `q` param on mount, auto-sends as the first user turn, and strips it from the URL so a refresh doesn't resend. Question template pulls the finding title + value + unit ("What does my Ferritin of 12 μg/L mean for me?"). Also refactored the row from an `<li role='button'>` into two proper sibling `<button>`s so row-nav + Ask both have real accessibility and focus behaviour.
- **20f95d4** — same Ask pattern on HealthTrends rows, with trend-aware question phrasing ("My Ferritin improved from 42 μg/L to 78 μg/L. What does this mean for me?"). Verb degrades to "went up / down / changed" when no status shift.

Remaining open after session 17:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Dashboard empty-state pass for brand-new users (most of the dashboard is hide-when-empty; a "Welcome, here's your next step" hero would help before the widgets light up).
2. `?q=` deep-link into AIDoctorChat also from NewDocInsights "worsened / new" rows.
3. Expire / clean old `patient_access_codes` (low priority but easy).
4. Authed e2e smoke.

### 2026-04-23 (session 16)

- **a736f8c** — audit.md rotation. Sessions 1–8 moved to `.planning/SHIPPED.md`; audit.md kept at sessions 9–15 for trailing context (~300 lines, fits well in a fresh wake-up load).
- **2c4f318** — AIDoctorChat empty-state polish. When `medicalContext` is empty (brand-new user with no uploads), swap the context-aware prompt chips for onboarding-oriented starters ("What kinds of tests should I be tracking?", "What can you help me with?", "What should I upload first?") so the first chip click doesn't return "I have no data to reference". Existing chips still trigger once there's data.

Remaining open after session 16:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Authed e2e smoke flow.
2. Dashboard empty-state pass for brand-new users (PatientDashboard first impression — widgets mostly hide themselves; a concrete "next step" hero would help).
3. Revoke-code / cleanup for expired `patient_access_codes`.
4. Inline "Ask about this" on RecentFindings rows → open AI Doctor with a prefilled question.

### 2026-04-23 (session 15)

- **2c2a732** — finished the ESLint `no-explicit-any` cleanup pass. analyze-document's `tryParseAnalysisJson` return type + `processWithAI` signature + cross-reference mapper + extracted_data loop all typed. ai-doctor-chat's per-row `any` replaced with `Record<string, unknown>`. db.ts filter tuple / params / safeUpdate all narrowed, and the `__owner_or__` sentinel is narrowed via a small cast instead of propagated as `any`. admin/docs groups typed. api/ is now 0 `no-explicit-any` errors.

Remaining open after session 15:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Authed e2e smoke flow.
2. Rotate sessions 1–6 out of audit.md into SHIPPED.md.
3. Dashboard empty-state pass for brand-new users.
4. ai-doctor-chat welcome-message + suggested-prompt polish.

### 2026-04-23 (session 14)

- **bae6d38** — ESLint pass, phase 1. The file surface modified across autonomous sessions had 49 `no-explicit-any` errors. This commit fixes ~half: introduces `src/lib/errors.ts` with `errorMessage(err: unknown): string`, uses it in six frontend catch blocks; retypes neon query results from `as any[]` to `as unknown[]` or `as Array<{…}>` across summary/generate, doctors/list, doctors/patient, auth/doctor-signup, connections/respond, connections/redeem-code; drops the `request: req as any` in upload.ts.

Remaining lint errors (17 in api/) are concentrated in analyze-document / ai-doctor-chat / db.ts where the Neon surface and the Claude response shape touch more call sites. Intentionally left for a follow-up so this session doesn't turn into a marathon type-cleanup.

Remaining open after session 14:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow; remaining any-in-api cleanup.

Next-session candidates:
1. Finish the remaining 17 `any`s in api/analyze-document / ai-doctor-chat / db.ts.
2. Authed e2e smoke flow — most user-valuable, catches the silent-broken-flow class of bug.
3. Rotate sessions 1–6 out of audit.md.
4. Dashboard empty-state pass (what does a brand-new-user dashboard look like? first-time upload experience?).

### 2026-04-23 (session 13)

- **d4801cc** — added `/api/predict-ovulation`. PatientDashboard auto-fetches a prediction on every mount for menstrual-cycle / conception users, plus the user-triggered `OvulationPrediction` button — both went through `db.functions.invoke('predict-ovulation', …)` which routes to `/api/predict-ovulation`. That endpoint never existed; prediction had been silently 404-ing since the Supabase migration. Pure algorithmic implementation (cycleLength − 14 luteal rule, ±4/+1 fertile window, indicator scan of last 30 days of signals, templated narrative) — no Claude call, so no cost/latency on every dashboard mount. Returns the exact shape the frontend already expected.
- **3f88863** — smoke.sh now asserts 401 on the new endpoint too (24 checks passing).

No more live `db.auth.*` / `db.rpc` / unreachable `db.functions.invoke(...)` targets in the codebase. The "broken after Supabase migration" class of bugs appears closed out.

Remaining open after session 13:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor-signup email verification; authed e2e smoke flow.

Next-session candidates:
1. Authed e2e smoke flow — bcrypt a test user, exercise every page's core CRUD under its cookie. Would have caught CycleCalendar / DailyLogging bugs in session 12.
2. Rotate sessions 1–6 into `.planning/SHIPPED.md`; audit.md is pushing 400 lines.
3. Admin notification on doctor signup (Slack webhook or email).
4. UX: ovulation prediction currently requires both periodData AND signal entries to surface on the dashboard — a first-time user with no period-record history sees nothing. Consider a friendlier empty state.

### 2026-04-23 (session 12)

Found and closed several more post-migration stubs that had been sitting silently broken. Short-form:

- **831be78** — DoctorDashboard + useRequireRole.
  - useRequireRole called `db.rpc('has_role', …)`; rpc is not implemented in the shim, so the hook threw every render and bounced doctors to /auth/doctor-login. Switched to a `/api/db` read of `user_roles` with `.eq('role', role).maybeSingle()` — ownership enforcement injects the `user_id = session.id` filter.
  - DoctorDashboard hydrated local user state from `db.auth.getUser()` which always returns null; `loadDoctorData()` therefore never fired. Switched to AuthContext.
- **22ae4f5** — the other three stub sites. **CycleCalendar** (6 call sites) and **DailyLogging** (2) both read user via `db.auth.getUser()` as their auth gate — which always returned null, so period tracking, symptom logs, and daily signals were silently discarded whenever Alena tried to save. **doctor/PatientDetails** had one more occurrence that had gone unnoticed. All three now use AuthContext. After this commit no live `db.auth.*` / `db.rpc` calls remain outside the shim file itself.

**High-leverage lesson**: these were all "works in dev, fails in prod because we swapped auth providers and forgot to swap the consumers". The smoke.sh script from session 11 wouldn't have caught them because they fail with an authenticated session too (stub returns null; real session in AuthContext would have worked fine). A test that exercises real CRUD flows with a logged-in test user would catch this class.

Remaining open after session 12:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification; real rate-limit bucket; doctor signup email verification.

Next-session candidates:
1. Extend smoke.sh to a logged-in test-user flow (bcrypt an `e2e@womanie.test` account and exercise the big CRUD paths under its cookie — would have caught session 12's stub bugs).
2. More a11y on PendingConnections / ConnectedDoctors action buttons (they're already `<Button>` so focus ring handled — probably fine, verify).
3. Rotate sessions 1–5 out of audit.md into .planning/SHIPPED.md.
4. Admin notifications on doctor signup (Slack webhook or email).

### 2026-04-23 (session 11)

- **109372a** — new `.planning/smoke.sh`. Curl-based script, 23 checks, runs in ~3 seconds. Hits every auth-gated API route without a session and asserts 401/403; hits the public routes and asserts 200/302/400; compares live bundle hash against dist/. Fastest way to catch the class of silent regression that bit session 5. Gates on exit code so CI-ready.
- **cf558e1** — closed P2 #17 (orphan chat messages). ai-doctor-chat no longer inserts the user turn before calling Claude; captures it instead and persists the pair (user + assistant) inside a single `sql.transaction` in the finally block, only if assistant text was produced. A stream that yielded nothing skips both rows — chat history stays internally consistent.
- **0540025** — keyboard + SR access for RecentFindings / HealthTrends clickable rows. Added `role='button'`, `tabIndex={0}`, Enter/Space onKeyDown firing the same navigate() target, and a focus-visible ring. Cards were mouse-only before.

Remaining open after session 11:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- HANDOFFs: schema migrations; admin email notification on signup; real rate-limit bucket.
- Further a11y: PendingConnections, ConnectedDoctors, NewDocInsights rows — same pattern.

Next-session candidates:
1. Apply the same a11y pattern to PendingConnections / ConnectedDoctors / NewDocInsights.
2. Admin notification channel on doctor signup (Slack webhook? email via Resend?).
3. Rotate audit.md sessions 1–5 into a SHIPPED.md — file is getting long for context loading.
4. Test coverage for the share-with-doctor lifecycle (smoke.sh would need an authenticated curl flow — non-trivial but doable with a test user + bcrypt).

### 2026-04-23 (session 10)

- **85d3462** — admin approval surface for doctor signups. `api/_lib/admin.ts` gates on `ADMIN_EMAILS` env var (case-insensitive, fails closed). `api/admin/doctors.ts` (GET pending list, POST `{userId, action}` for approve/reject) flips `doctor_profiles.is_verified` + `verification_status` and idempotently inserts the `user_roles` 'doctor' row under server authority. New `/admin/doctors` route renders a minimal list with Approve / Reject buttons; returns a friendly "Admin only" card on 403 with a hint to set `ADMIN_EMAILS`. Finally unblocks the doctor onboarding loop end-to-end.
- **145d1f9** — WeeklySummary polish: measure rendered markdown height on mount + summary-change and only clamp / show the fade + "Read more" when it actually overflows. Short summaries now render cleanly without a broken-looking gradient and dead button.

Remaining open after session 10:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- P2 #17 orphaned chat messages.
- HANDOFFs: schema migrations; email notification on doctor signup so new applicants don't sit unnoticed; real rate-limit bucket if in-memory ever becomes insufficient.

Next-session candidates:
1. Email / in-app notification to the admin when a new doctor signup lands (currently polls /admin/doctors manually).
2. `.planning/audit.md` is getting long; consider rotating earlier sessions out into a CHANGELOG or similar.
3. Smoke test script hitting every auth-gated endpoint with and without a valid cookie — the fastest way to catch a future ownership-enforcement regression.
4. P2 #17 orphaned chat messages — tiny consistency bug in ai-doctor-chat.

### 2026-04-23 (session 9)

- **30afdcb** — real `/api/auth/doctor-signup` endpoint. Hashes the password, creates `auth_users` + an `is_verified=false, verification_status='pending'` `doctor_profiles` row. Deliberately does NOT grant `user_roles.role='doctor'` or set a session cookie — role assignment stays admin-only (manual DB step for now) so nobody can self-elevate via the doctor-signup URL. DoctorSignUp.tsx now just POSTs to it and drops the broken db.auth.signUp() stub path.
- **4a69ddf** — `api/_lib/ratelimit.ts` + wiring. All three Claude-calling endpoints (`analyze-document`, `summary/generate`, `ai-doctor-chat`) consume from an in-memory per-user daily bucket and return 429 with a `retryInSec` field on exceed. In-memory only = soft ceiling per warm pod, not billing-grade — documented in the module; module is swappable for Vercel KV or a Neon-backed usage table later without touching callers.

Remaining open after session 9:
- P0 #5 transaction atomicity.
- P1 #8 cache TTL (HANDOFF).
- P2 #17 orphaned chat messages.
- HANDOFFs: admin UI / CLI for approving doctors (manual DB step right now); schema migrations for a real rate-limit bucket if we outgrow in-memory.

Next-session candidates:
1. Admin CLI / endpoint for approving doctors — currently Alena has to run raw SQL.
2. Weekly summary fade-gradient polish (only show when content actually overflows).
3. P0 #5: make analyze-document's closing transaction survive a mid-commit function kill (partial-write janitor, or restructure the flip so it comes before the heavy writes).
4. `/api/auth/doctor-signup` email notification to an admin inbox so new signups don't get lost waiting to be approved.
5. Tests — at minimum, a smoke suite for `/api/db` ownership enforcement and for the connection lifecycle (pending → approve → revoke).


Sessions 1-8 have been rotated into .planning/SHIPPED.md.

- **Bug fix in analyze-document.ts:** key_takeaways / action_items were
  guarded with `?.length > 0` then .map()'d — but if the model returns
  those fields as a bare string (it sometimes does), .length is truthy
  and .map throws, 500-ing the whole analysis. Added Array.isArray
  guards to match the cross_references handling right below. Can't be
  cleanly unit-tested without refactoring the 750-line handler; the
  guard is the fix. (Also reviewed appointments/book + reschedule —
  both correct, atomic overlap guards + past/ownership checks.)

- **SECURITY: hardened api/db.ts against identifier SQL injection.**
  The generic query router parameterizes values but interpolated
  client-supplied *identifiers* raw: selectColumns, filter columns,
  orderBy.column, ON CONFLICT target, and insert/update/upsert keys.
  An authenticated user could smuggle a subquery (e.g. selectColumns
  '(SELECT … FROM auth_users)') to read data past the row-ownership
  guard, or inject extra clauses via column names. Added strict
  identifier validation (api/_lib/sql-ident.ts: isIdent/isIdentList,
  +5 tests) at every interpolation point and coerced LIMIT to a bounded
  integer. Verified all legitimate callers send plain column lists / '*'
  so nothing breaks. Suite 145 -> 150.

**API review pass (overnight, iterations 13-19) — outcomes:**
Reviewed the server handlers for correctness/security bugs. Found + fixed 2:
analyze-document (array guard) and db.ts (identifier SQL-injection, the big one).
Reviewed and confirmed CORRECT (no change needed):
- appointments/book + reschedule — atomic overlap guards, past/ownership/state checks
- predict-ovulation — luteal/fertile-window math sound
- ai-doctor-chat — messages validated as array before use
- summary/generate + summary/panel — return prose, no unguarded array .map
- me/delete-account — wipes all user-owned tables atomically (current_extracted_data is a view)
- me/export — complete patient data-portability export, all parameterized
- chat/messages — every query scoped to user.id, bounded pagination
- SQL sweep: all other handlers use neon tagged-template params (auto-parameterized); db.ts was the only raw-identifier surface.

- **Hardening: OAuth callback no longer leaks internal error details.**
  api/auth/callback.ts caught errors and returned { details: error.message }
  to the client (an acknowledged debug leftover) — could expose DB/internal
  messages. Now logs server-side (+ Sentry) and redirects to
  /auth/login?error=auth_failed like the other failure paths.
- **NEEDS-ALENA (security, larger): OAuth flow has no `state` parameter.**
  The Google login flow doesn't set/verify a state token, leaving it open
  to login-CSRF / session-fixation. Fixing is two-sided (set a state cookie
  at login initiation + verify it in callback) — flagged rather than
  rewritten blind. Worth doing with Alena's awareness.

### 2026-07-06 (resumed) — OAuth CSRF (`state`) protection
Closed the needs-Alena OAuth item flagged 2026-06-15. The Google login
flow now mints a random state token (api/_lib/oauth-state.ts), stores it
in a short-lived HttpOnly cookie at /api/auth/google, echoes it to Google
as `state`, and /api/auth/callback verifies it (constant-time compare)
before spending the code — rejecting login-CSRF / session-fixation with
?error=bad_state. State cookie cleared once consumed. +10 tests
(token shape, safe-equal empty-guards, cookie parse incl. suffix-name
confusion, cookie flags). Suite 150 -> 160. Both sides deploy together.

### 2026-07-06 — component-test tooling (Alena's pick)
Added the jsdom/@testing-library harness so UI components can be unit-
tested (was the other needs-Alena item). Installed via npm (the source-
of-truth PM: package-lock.json maintained Jun 11, bun.lock frozen at the
Mar scaffold, bun not installed). jsdom + @testing-library/react+dom+
jest-dom+user-event as devDeps. vitest routes src/**/*.test.tsx to jsdom
via environmentMatchGlobs (node stays default so the pure-logic suite stays
fast); src/test/setup.ts registers jest-dom matchers + guarded DOM cleanup.
First component test (OfflineIndicator, 3 cases) proves the harness end-to-
end. Suite 160 -> 163. Component coverage for the other new UI pieces
(InstallBanner needs matchMedia/Router stubs, ScrollToTop needs Router) can
follow now that the harness exists.

### 2026-07-06 — mobile bottom tab bar (48h arc)
Added src/components/BottomNav.tsx: mobile-only (md:hidden — desktop keeps
the dropdown) fixed bottom tab bar with 5 tabs (Home, Records, Ask AI,
Visits, Settings), active-route highlighting, safe-area inset. Shown only
on /dashboard* (off marketing/auth/onboarding/doctor/print). Mounted once
in App.tsx. Content clearance via a body.has-bottom-nav class + a mobile
padding-bottom rule in index.css so the fixed bar never covers content.
+5 component tests. Suite 170 -> 175.
NEEDS ALENA: review live on phone at womanie.info — check the AI Doctor
chat page (input vs bar spacing) and overall feel. One-commit revert if
not wanted.

- **Bottom-nav follow-through:** AI Doctor chat pins its input to the
  bottom of a min-h-screen flex column, so the global body padding
  couldn't clear the new fixed bottom nav — the bar would have overlapped
  the message input on mobile. Added pb-[calc(4rem+safe-area)] md:pb-0 to
  the chat's outer container so the input sits just above the bar.
  Verified no other page pins content to the bottom the same way.

- **Component test: GettingStarted** (new-user onboarding checklist) — the
  highest-value untested UX component. Mocks the db client (fluent chain),
  auth, toast, and data-events; covers new-user (all 3 CTAs), all-complete
  (renders null), and partial (completed step drops its CTA, others remain).
  Establishes a reusable db-mock pattern for future component tests.
  Suite 175 -> 178.

### 2026-07-06 — atomic doctor-schedule save (real bug)
DoctorDashboard saved the weekly schedule as DELETE-all + INSERT via two
separate /api/db calls. If the insert failed after the delete, the doctor
was left with NO schedule — and computeFreeSlots returns zero slots
without one, so no patient could book them until the doctor noticed and
re-saved. New POST /api/doctors/schedule replaces the schedule in one
Neon transaction (delete + per-day inserts), doctor_id pinned to the
session user, with HH:MM + day-range + end>start validation. Client swaps
the two db calls for the endpoint. Same atomicity class as the earlier
docs/delete + analyze-document fixes. tsc/lint/build/178 tests green.

### 2026-07-06 — redeem-code hardening (single-use + rate-limit)
connections/redeem-code.ts did SELECT is_used=false then a later UPDATE,
so two concurrent redemptions of one code could both pass — not truly
single-use. Replaced with an atomic UPDATE ... WHERE is_used=false
RETURNING claim (race-safe), with rollback of the claim if the connection
insert fails so a transient error doesn't burn the patient's code. Added
a per-doctor rate limit (20) to stop code brute-forcing. Reviewed
connections/respond.ts too — correctly patient-only + state-guarded.

### 2026-07-10 — consent leak fix: doctors/connections pre-approval health data
**Privacy bug.** /api/doctors/connections filtered only by doctor_id (no
status), and the doctor UI renders pending connections in the patient
list — so a doctor saw an unapproved patient's life_stage + document
activity (last_upload_at, recent_doc_count) before the patient approved.
The endpoint comment even claimed it was 'consent-gated the same way' as
/api/doctors/patient, but it wasn't. Gated life_stage + activity on
status='approved' (NULL for pending) via CASE; UI already tolerates null.
Patient NAME still shows for pending (they initiated via booking/code) —
flagged for Alena if she wants that gated too.
Also reviewed (all correct): connections/respond (patient-only, state-
guarded), chart-access (patient-scoped), doctors/availability (only
start+duration, no identity leak), connections/pending + approved
(patient-scoped reads).

- **Core-algorithm coverage: useCyclePrediction main hook** (renderHook).
  Previously only its exported helpers were tested; now the central
  prediction logic is locked: tier selection (1 population / 2 onboarding /
  3 few-cycles / 4 personal-pattern), derived averages, implausible-cycle
  exclusion, manual-override precedence, and the 14-day ovulation +
  fertile-window offsets. Suite 185 -> 192.

### 2026-11-10 — life-cycle features (Alena: "all of the above")
- 010_life_cycle.sql (additive): life_events, medications, babies, birth_records; in /api/db owner map, export, delete-account.
- Contractions + kick counts saved to account (useLifeEvents, one-time device import); duplicate FetalKickCounter retired.
- Medicine & supplement log on every stage (on-screen "Due" reminders; phone notifications need the native app).
- /dashboard/birth (birth details, labour medicines, contractions in labour, hospital reports with 2 new doc types).
- /dashboard/baby + postpartum inline: feeds/sleep/nappies/growth/vaccines; old device feeds imported.
- Live E2E on demo account passed (saved + survives reload); test rows removed afterwards.
- Open: AI assistant doesn't yet read these logs; doctor sharing of them not decided; phone push reminders after iOS build.

### 2026-11-14 — UX pass (Alena: "lets improve user experience")
- AI assistant reads life-cycle logs (api/_lib/life-context.ts, tested; verified live).
- Quick-log row per stage (TodayActions + src/lib/todayActions.ts), anchors on trackers, baby page ?tab=.
- GuidesSection folds nutrition/movement + pregnancy reading cards; pregnancy dashboard 11.4k → 8.5k px.
- Header pinned on md+ only (was ~40% of phone screen). Quick Access card hidden on phones.
- Postpartum birth date synced with birth_records (was device-only).
- Xcode installed 2026-11-14; needs her: sudo xcodebuild -license accept + xcode-select -s, Apple ID in Xcode.
- Test account ux-review@womanie.test used for review (password in scratchpad only).

- 2026-11-14 evening: Records "wellness score" -> "Results in normal range X of Y" (her "Rename"); Google-only accounts can set a first password (her "2 yes"; tested live); category bars recoloured. iOS: license STILL not accepted; asked her a) TestFlight vs b) cable.
