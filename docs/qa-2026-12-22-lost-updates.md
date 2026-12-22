# QA 2026-12-22: lost updates (two tabs, two devices, two quick taps)

**Scope.** Every place where the browser reads a whole list or object row, changes it, and writes the whole thing back through `/api/db`, so that a second save from another card, tab or device in between is lost. Visit questions were fixed earlier the same day (`POST /api/me/visit-questions`, commit 7f23228c). This round fixes the two worst remaining cases the same way: a merge on the server with a version check (Postgres `xmin` compare-and-swap, retried with jitter). Both run under `api/_routes` and `router.ts`, so there is no new serverless function. The rest are ranked below with a recommendation.

**Gates.** `npm run typecheck` 0, `npx vitest run` 0, `npx vite build` 0 (after the review round: 460 files passed, 1 skipped; 4739 tests; no flake re-run needed).

**No schema change and no migration.** Both fixes use the same rows and columns the app already reads and writes. Nothing was applied to the live database.

**Proof on real Postgres 17.** I built a throwaway local database from `db/migrations` plus a stand-in `daily_health_signals` (the original Supabase definition: `mood text[]`, `symptoms text[]`, `intercourse jsonb`, `notes text`), ran the two server stores through `pg` with real concurrency, and dropped the database afterwards. These all passed:
- 10 first saves to an empty day at once. Every one was kept: 10 symptoms, 10 note segments and 10 intercourse entries.
- The daily log form and the pill card saved at the same moment. Both kept.
- 10 devices each added a blood-pressure reading at once. All 11 readings were there.
- 5 first saves of a new item at once. All kept, and another user's row with the same key was untouched.
- Review round, on a fresh throwaway database: a real `{}` intercourse row (written as today's upsert writes it) takes a new entry. A resent save with the same entry id adds it once. "Pill: forgot it, took it at noon" survives the pill tick. "Sleep: bad night, woke at 3.\nCalmer later." survives a concurrent "Sleep: 6h" plus "Pill: late", with its line break and final full stop. 10 concurrent first saves were still all kept.

---

## Ranking

Risk = how often she would edit the same thing from two places × how bad the loss is.

| # | Where | Writers of the same row | Loss before | Risk | Status |
|---|---|---|---|---|---|
| 1 | **Day log** (`daily_health_signals`, one row per day) | Daily log form, cycle-calendar day sheet, pill card (`ContraceptionDashboard`), ovulation-test card, offline queue (`PendingSync`) | The form loaded at 8:00, the pill was ticked at 9:00 and the form was saved at 9:05: the pill tick was gone, and with it the pill reminder logic and the streak. Two quick taps on the calendar could land out of order, and the earlier tap won. A log queued offline replaced everything saved on another device since. | **High.** Daily, several cards in **one** tab write the same row | **Fixed** |
| 2 | **Account-synced device data** (`user_app_data`: BP log, pregnancy weight log, EPDS history, PMS check, cervical screening, screenings, vaccinations, beta-hCG, hospital bag, visit-prep ticks, recovery check-ins, contraception dates, notification prefs, ... 30+ items) | Every card that calls `pushAccountData` | Each save upserted the device's whole copy. A phone left open since yesterday that added one reading wiped the laptop's readings from the account, and the laptop then took the shorter list on its next load. Closing the tab inside the 400 ms debounce lost the edit for good. | **High.** Medical readings in pregnancy (BP, weight), phone + laptop is the normal pattern, and the page syncs only once per load | **Fixed** |
| 3 | Birth plan (`birth_plans.plan`, one JSON object) | `BirthPlanCard` (debounced upsert of the whole plan) | A second device with the plan open overwrites everything filled in elsewhere, wholesale | Medium. Edited over weeks, possibly with a partner on another device, but rarely at the same time | **Fixed** (Fix 3) |
| 4 | IVF plan (`ivf_plans.plan`) | `useIvfPlan.save` (whole-object upsert; `trigger_at` drives the trigger-shot push) | A stale tab saving a date overwrites a newer trigger time, which also moves the push reminder | Medium-low. Few edits, but a wrong trigger time is serious | **Fixed** (Fix 3) |
| 5 | Medicine edit (`medications` row) | `MedicineLog` edit form (sends every field of the form) | Two devices editing the same medicine: the last form wins field by field (dose and supply) | Low. Rare, and one row per medicine | **Fixed** (Fix 4) |
| 6 | Birth record (`birth_records`, `babies`) | `BirthRecord` form (whole row) | The same pattern, but filled in once | Low | Open |
| 7 | Life events (`life_events.data` per event: feeds, sleeps, nappies, kicks) | `useLifeEvents.update` (retime and edit of ONE event) | Insert-only per event; only a simultaneous edit of the same event | Very low | No action |
| 8 | Profile columns (`profiles`), period rows (`period_tracking`), IVF events, appointments | Single-column updates or row-per-item | Last write per column, which is expected behaviour | None | No action |

Not affected: localStorage-only per-device UI state (it is not shared), and push or calendar-feed prefs (their own endpoints).

---

## Fix 1: Day log — `POST /api/me/day-log`

Files: `api/_lib/day-log-merge.ts` (rules, save loop, SQL store), `api/_routes/me/day-log.ts`, `router.ts`, `src/lib/dayLog.ts` (client), `DailyLogging.tsx`, `CycleCalendar.tsx`, `lib/dayNotes.ts` (pill and ovulation cards), `PendingSync.tsx`, `lib/pendingUpserts.ts`.

Each save sends `base` (the day as that screen loaded it) and `next` (the day as she wants it). The server applies only her change to the row as stored:
- **mood and symptoms:** what she ticked is added, what she unticked goes, and everything else stays (ticks from elsewhere too);
- **intercourse entries:** counted, so adding one adds one;
- **discharge:** her value if she changed it, else the stored value;
- **notes, merged segment by segment** (`Pill: on-time`, `BBT: 36.6°C`, her own words). A segment she adds or removes is added or removed. A new value for a label (`Pill: late`) replaces the stored segment with that label. All other segments stay. `Sleep` and `Sleep quality` count as different labels.

Writes are a compare-and-swap on `xmin`, retried up to 5 times with 20-80 ms of jitter, and then 409. A day with no row is created with `ON CONFLICT DO NOTHING`, and the loser of that race merges into the winner. Only the fields sent are touched, and `user_id` always comes from the session.

Client details:
- The form re-shows the day as saved, including anything merged in from elsewhere. Its next save diffs against that, so it never "removes" a pill tick it did not show.
- An online save drops today's offline-queued entry, which it already included. Before, `PendingSync` re-sent it later and overwrote the save.
- A queued entry keeps the base from before its first offline save. Entries queued by older versions have no base and are merged as additions only, so nothing is removed.
- Calendar taps apply the server's answer only if no later tap for that day is in flight.

## Fix 2: Account-synced device data — `POST /api/me/app-data`

Files: `api/_lib/merge3.ts` (generic three-way JSON merge), `api/_lib/app-data-merge.ts`, `api/_routes/me/app-data.ts`, `router.ts`, `src/lib/account-data.ts`.

- The device keeps the value it last saw in the account (`<key>__account_base` in localStorage, plus an in-memory copy per page so two tabs of one browser each merge against what they showed). Each save sends `{ key, value, base }`. The server merges `merge3(base, mine, stored)`:
  - **arrays:** her additions and removals apply, and other devices' additions and removals stay. Items with an `id` are merged field by field. Items without one are matched by content, with duplicates counted, so two equal readings stay two.
  - **objects:** merged key by key.
  - **plain values:** hers wins.
  - **no base known:** nothing is removed.
- The merged value comes back and becomes the local copy. The card is told to re-read (`onAccountDataRefresh`).
- An edit is marked unsynced as soon as it is written, once this page load's first sync has worked. A tab closed inside the debounce is then sent on the next load, merged. It is not marked before that sync, so a default written on mount never counts as her edit.
- The rules of `account-data.ts` still hold: copy-up stays insert-only, nothing is deleted, and an unreachable account changes nothing.

## Fix 3: IVF plan and birth plan — `POST /api/me/plan`

Files: `api/_lib/plan-merge.ts`, `api/_routes/me/plan.ts`, `router.ts`, `src/lib/planSave.ts`, `src/hooks/useIvfPlan.ts`, `TriggerShotTimer.tsx`, `BirthPlanCard.tsx`.

- Body `{ table: 'ivf_plans' | 'birth_plans', base, value, shared?, baseShared? }`. The server merges `merge3(base, value, stored)` field by field (dates, scan days, ticked wishes, section notes), with the same `xmin` compare-and-swap, 5 retries and then 409. A first save uses `ON CONFLICT (user_id) DO NOTHING`, and the loser merges into the winner. `user_id` always comes from the session.
- **IVF trigger time** (`triggerAt` + `triggerTz` together): if only she changed it, hers applies. If only the other side changed it, theirs applies. If both changed it, or the device has no base and a time is stored, **the stored time is kept** and the answer says `triggerKept`. The hook then returns `'conflict'`, shows the stored time, and the trigger card says "changed on another device". A stale tab can never move or clear a newer trigger time. `trigger_at` and `trigger_timezone` are derived on the server from the merged plan on every write.
- Without a base, an empty field in hers never clears a field stored elsewhere.
- **Birth plan sharing:** her `shared_with_doctor` applies only if she changed it, so a stale tab never re-shares. Without a base, only unsharing applies.
- The card and hook advance their base only when the answer belongs to their latest edit or save. Otherwise the next save sends the newer edit against the old base, and the server merges both.
- `useIvfPlan` no longer tells other cards to re-read after a failed save, because that re-read showed the older account copy over the dates she had just entered on the device.

## Fix 4: Medicine edit — changed fields only

`MedicineLog.tsx` sends only the columns that differ from the row the form opened with (name, dose, times, start date, supply and cycle columns). An unchanged form writes nothing. History (`med_change`) is unchanged.

## Review round 2 (independent review of ee86e95c: PASS WITH FIXES, 1 blocker, all fixed)

- **B1, a clear from a device without a base was refused silently.** If the account read had failed, or she tapped before it finished, the card showed empty fields while the reminder still fired for a cancelled cycle. The trigger card now sends the time she cleared (`clearedTriggerAt`). The server clears it only while that is still the stored time. Otherwise it keeps the newer time and she gets "changed on another device". A no-base save that leaves the time out without clearing it also keeps the stored time, and now says so (`triggerKept`) instead of staying silent.
- **F1, two quick saves from one tab** (20:00, then 21:00): `useIvfPlan` runs saves one at a time. The second is sent against the plan the first left in her account, so it is no longer taken for a change made elsewhere.
- **F2, a trigger moved between the reminder run's read and the send:** `push-run.ts` reads `trigger_at` for that user again right before sending, and skips the reminder if it changed or was cleared (`skippedChanged`).
- **F3, old rows with a time but no zone:** a missing or invalid zone reads as Europe/Zurich, the way the app reads it, before the trigger times are compared.
- **F4:** `''` counts as not filled in, both for the trigger time and for the no-base rule.
- **F5, medicine "second half" start day:** it is recomputed from the cycle length, which can load after the form opens. The cycle columns are sent only if she changed the cycle-day choice. The reviewer's cleared-fields test is in: a dose, pack size or course end she clears is still sent as empty.

**Still open: old app versions.** A phone or tab still running the previous bundle can write whole rows to `ivf_plans`, `birth_plans` and `medications` through `/api/db`, last write wins. That includes re-sharing a birth plan she unshared and moving a trigger time. Plan: after a grace period (once the new bundle has been out long enough for old tabs to reload), make `/api/db` refuse whole-row upserts on `ivf_plans` and `birth_plans`, and full-row medicine updates.

**Old app versions: retired (cutoff 2027-01-19).** Done in `api/_lib/whole-row-retire.ts`, called from `/api/db`.
- The current app sends `X-Womanie-Client: merge-1` on every `/api/db` call (`src/integrations/db/client.ts`). It is a fixed "saves by merge" marker, not the build id, so a current tab left open across a deploy keeps working.
- From the cutoff, `/api/db` refuses an unmarked insert, upsert or update on `visit_questions`, `daily_health_signals`, `user_app_data`, `ivf_plans` and `birth_plans`, and an unmarked update or upsert on `medications` (adding a new medicine stays allowed). The reply is **426** `{ code: 'client_outdated', reload: true }` and nothing is written.
- **Cutoff:** env `WHOLE_ROW_WRITES_CUTOFF` (strict `YYYY-MM-DD`, UTC midnight; anything else, e.g. `1`, which `Date.parse` reads as 2001, means the default), default **2027-01-19**, 4 weeks after the merge saves went out. Until then unmarked writes still go through, so a phone that has not reloaded yet loses nothing. Set an earlier date to start refusing sooner; an unreadable value falls back to the default, never to "no cutoff".
- Reads and deletes are never refused. The merge endpoints (`/api/me/visit-questions`, `/api/me/day-log`, `/api/me/app-data`, `/api/me/plan`) are separate routes and do not go through this check.
- Each unmarked write is logged (`whole-row write from an old app version:`) with the verdict (`grace` before the cutoff, `refuse` after), table, operation and a per-instance count only: no user id, no row data. The `grace` lines show how many old copies are still writing before the cutoff bites.
- An app that gets the 426 asks its service worker for the new version (`src/lib/clientOutdated.ts`, once a minute at most); the existing `controllerchange` handler in `main.tsx` then reloads at a safe moment. Without a service worker (the iOS app's web view) it reloads the next time the app goes to the background. The medicine form shows "A newer version is ready — please reload" instead of "Could not save". Versions from before today do not know the 426, so they show their usual "could not save" message and pick up the new version on their next foreground check or reload.
- Tests: `api/_routes/db.whole-row.test.ts` (per table: each old write refused after the cutoff without the marker, allowed before it, unaffected with the marker; reads and deletes allowed; env cutoff; log has no personal data; client and server markers match) and `src/integrations/db/client.test.ts` (marker on every call, 426 triggers one update check).

---

## Review round (independent review of 88c36b80: FAIL with 3 blockers, all fixed)

- **B1, her own words were replaced.** Adding an app segment dropped every stored segment with the same label, including her own words ("Pill: forgot it, took it at noon" when the pill card ticked, "Sleep: bad night" when the form added "Sleep: 6h"). Now only the app's own fixed formats are replaced by a new value of the same kind (the same patterns the form reads back: `Flow`, `LH test`, `Pill`, `BBT`, `Sleep: 7h`, ...). Anything else is never replaced.
- **B2, days with intimacy `{}`.** The live column `daily_health_signals.intercourse` is **jsonb** (checked read-only on the live database). Today's `/api/db` upsert sends the JS array as a Postgres array literal. So on live today, **calendar intimacy logging with any entry fails**, and an empty list is stored as `{}`. This branch writes JSON text, which fixes it. The server reads a non-list (`{}`) as no entries instead of refusing with 400, and so does the calendar (`Array.isArray`). Tested on a real `{}` row on Postgres 17.
- **B3, a queued offline log loaded into the form.** If the queue sent it before she saved, what she then removed came back. The form now remembers the queued row it loaded (or last queued). If that entry has left the queue by save time, the server holds it, so her save is merged against it.
- **F1.** The queue retries a day log answered with 401, 408, 409, 429 or 5xx later instead of counting it as a refusal (5 refusals drop an entry). A 400 is still a refusal.
- **F3.** `flushUpserts` no longer puts back an entry taken off during a failed send (the form saved that day online meanwhile). A newer entry queued during the send wins.
- **F5.** An edit made before this page load's sync worked (offline start, or before the sync finished) is marked `__unsynced = '2'`. On a later load it is sent as a merge if the device has synced before (it has a base). On a device that never synced, the account wins as before (with the backup kept), so a default written on a new phone's mount never replaces her data.
- **F6, her formatting.** When only one side changed the note, that side's text is kept exactly as typed. When both changed, the merge works on the text with its separators, so line breaks, a final full stop and repeated sentences are kept (removing one copy removes one).
- **F7.** The calendar gives each new intimacy entry an `id`, so a save sent twice (offline replay) adds it once. Older entries without an id are still counted.

## Trade-offs of the account-data merge (review F4)

- **The same plain value changed on two devices: hers wins.** This covers a reminder time, a phone number or a yes/no. Last write wins per field, never per item or per whole list.
- **No base known** (an edit queued by an older version, or on a device that never saw the account): nothing is removed. A reading she deleted on that device can come back, but nothing is lost.
- **Items without an `id`** (blood-pressure readings, weight entries) are matched by content. Editing one is "remove the old, add the new", so an edit on one device and a delete of the same reading on another keeps the edited copy.
- **Order.** Her order comes first. Items added elsewhere are inserted at their position in the stored list (top for newest-first lists). Lists the app sorts for display are unaffected.
- **Two tabs of one browser.** Each tab merges against what it loaded (in-memory base), and the stored base serves only the next page load.
- **The server only sees JSON.** It cannot check that a merged checklist or log is valid for the card. The cards already validate what they read (they filter malformed entries), so a merge cannot crash a card, but it can produce a combination no single device made.

## Recommendations for the rest

- **3 Birth plan and 4 IVF plan:** move both to the same pattern with `merge3` on the stored object. Store the loaded `plan` as the base in the hook and add `POST /api/me/plan` with `{ table: 'birth_plans' | 'ivf_plans', base, value }`. This is about 60 lines plus tests. For the IVF plan, derive `trigger_at` and `trigger_timezone` on the server from the merged plan so the push time always matches it. Do the IVF plan first: a stale trigger time misfires a reminder.
- **5 Medicine edit:** send only the fields the form changed (diff against the row it opened with) instead of the whole form. That is a client-only change, about 15 lines in `MedicineLog.tsx`.
- **6 Birth record:** the same as 5 (send only the changed columns) if it ever becomes editable from more than one place. No action now.
- **7 and 8:** no action.
- **Generic guard (later):** `/api/db` could refuse `upsert` on `user_app_data` and `daily_health_signals` once no client sends one. This round deliberately left that alone: phones still running the previous bundle keep working until they reload.

## Tests

- `api/_lib/merge3.test.ts` (9): stale phone plus laptop readings, delete plus add, newest-first order, duplicate readings, id items merged field by field, objects key by key, no base.
- `api/_lib/day-log-merge.test.ts` (14): merge rules; concurrent pill tick plus form save; a form opened before the tick; two quick taps out of order; two first saves of an empty day; an old queued log without a base; conflict after retries; no write when nothing changed; validation (a `user_id` in the body is ignored); SQL scoping and the version check.
- `api/_lib/app-data-merge.test.ts` (10): two concurrent BP readings, a stale tab, delete, a concurrent first create, checklist ticks from two devices, an old JSON-string row, no-op, conflict, validation, SQL.
- `api/_routes/me/merge-saves.test.ts` (8): both routes dispatched by the router, 401/405/400, session user only, 409 on a row that keeps changing.
- `src/lib/account-data.test.ts` (+4, and 1 updated: the sync now also notes the base key), `src/lib/pendingUpserts.test.ts` (+3), `src/lib/dayNotes.test.ts` (rewritten for the merge call).
- `OfflineLogging.test.tsx` (+1: an online save drops today's queued entry and merges against its base). `DailyLoggingPain`, `DailyLoggingPeriod` and `OfflineLogging` now stand in for the endpoint with `src/test/dayLogFetch.ts` instead of the old upsert mock; their assertions are unchanged.
