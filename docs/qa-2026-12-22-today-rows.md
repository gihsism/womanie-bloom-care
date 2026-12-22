# QA 2026-12-22: Home "Today" rows, accuracy audit (all 9 stages)

Scope: `src/lib/todayItems.ts` (`rankedTodayItems`, the rows and their ranking),
`src/hooks/useTodaySignals.ts` (what feeds them), `TodayList` in
`src/components/dashboard/HomeBlocks.tsx` and `PatientDashboard.tsx` (how they show).
Checked against the cards each row links to. No medical wording was changed.

## Row inventory

Tier = rank group (URGENT first, then ACT, HEADS_UP, NUDGE; within a group, the order below).
"Day" = the phone's local day unless marked Swiss.

| Row id | Stages | Tier | Target | When it shows / stops |
|---|---|---|---|---|
| urgent-result | all | URGENT | Records | latest reading per test has the lab's critical flag (no age limit, see O1) |
| ivf-warning | ivf | URGENT | stage `#ivf-tww` | a two-week-wait warning sign logged in the last 48 h; a 144 sign gives the 144 row (matches the card: "Call 144 now" / "Call your clinic now") |
| recovery-red-flag | postpartum | URGENT | stage `#recovery` | red flag in a recovery check-in dated today or yesterday; label per flag (chest -> 144, heavy bleeding, doctor now, self-harm 143, today) |
| contraception overdue rows | contraception (non-pill methods) | URGENT | stage `#contraception` | overdue injection / change from her dates |
| visit-today | all | ACT | Visits | a visit still ahead on today's Swiss day; Swiss time, "(Swiss time)" abroad |
| doctor-note | all | ACT | Visits | notes from the last 14 days |
| flagged-results | all | ACT | Records | same count as Records; skipped when each is already an urgent row |
| pill-missed | contraception, daily pill | ACT | stage `#contraception` | today's pill unticked after her reminder time, or yesterday's unticked (regular tickers only); not in the pill-free days |
| ttc-log | conception | ACT | stage `#ovulation-tests` | fertile window ovulation test / temperature for a tester / charter, not logged today |
| contraception urgent rows | contraception | ACT | stage `#contraception` | change / check due today |
| ivf-<date> (today) | ivf | ACT | `#ivf-trigger` / `#ivf-tracker` | clinic date today (device time zone, as the IVF card) |
| medicine-due | all | ACT | Log sheet, medicines | a reminder time passed today without a tick |
| vaccination-due | pregnancy | ACT | stage `#vaccinations` | vaccine in its window, not received / "not now" |
| postnatal-check | postpartum | ACT | stage `#recovery` | weeks 5-8, no visit logged since |
| baby-vaccination | postpartum | ACT | Baby, Vaccines tab | 3 days before to 21 days after 2/4/9/12 months, nothing logged around it |
| period-late / period-soon | menstrual-cycle, conception | ACT | Log sheet | late 1-14 days (ovulation-adjusted prediction) / due within 2 days; off with "Period notes in the app" |
| pms-soon | menstrual-cycle | HEADS_UP | stage `#pms` | 3-7 days before the period (card's 5-day window) |
| ivf-<date> (tomorrow) | ivf | HEADS_UP | as above | clinic date tomorrow |
| contraception later rows | contraception | HEADS_UP | stage `#contraception` | due within a few days |
| medicine-supply | all | HEADS_UP | stage `#medicines` | course / pack ends within 3 days |
| visit-soon | all | HEADS_UP | Visits | next visit 1-7 Swiss days ahead |
| screening-due | menopause, post-menopause | HEADS_UP | stage `#screening` | a logged screening overdue or due within 30 days |
| cervical-due | menstrual-cycle, conception, contraception, ivf | HEADS_UP | stage `#cervical-screening` | due within 30 days or overdue |
| mood-check | pregnancy, postpartum (to week 26) | NUDGE | stage `#mood-check` | EPDS never taken, or 14 days (30 from postpartum week 13) since the last |
| mood-weekly | the other 7 stages | NUDGE | Log sheet | 7 days since a mood tick; no ticks: Mondays only |
| breast-check | cycle, conception, contraception, ivf, menopause, post-menopause | NUDGE | stage `#breast-awareness` | optional monthly reminder she switched on |
| setup | all | NUDGE | Me `#profile` / Records / Log | getting-started not finished and not hidden |

Checks that passed without a change:
- Every stage-page target exists in the stage section where its row can show (StagePage: `#pms` cycle stages, `#cervical-screening` and `#breast-awareness` blocks cover exactly CERVICAL_STAGES / breast STAGES, `#screening` in MenopauseDashboard, `#ivf-tww` / `#ivf-trigger` in the IVF cards, `#medicines` on every stage).
- No row shows outside its stage: every stage-only row is gated by `mode` in `rankedTodayItems` or in its lib (cervical, breast), and the hook's per-stage values (pill, babies, TTC, IVF, recovery) are gated again.
- Wording against the cards: IVF warning row = card's "Call 144 now" / "Call your clinic now"; postpartum rows use the shared HOME_ROW lines; pill row vs card; period late row vs PeriodLateCard (same ovulation-adjusted day count).
- Time zones: only the visit rows use Swiss time (as Visits); every other row uses the phone's day, as the card it links to does (pill card, IVF card `deviceTz`, cycle). Clock changes: period countdown and pack day count calendar days across 29 Mar / 25 Oct 2026 (new regression test).
- Stale data: the late row stops after 14 days late; IVF signs after 48 h; red flags after yesterday; doctor notes after 14 days.

## Bugs found and fixed

The database client never throws: a failed read returns `{ data: null, error }`, and the
two API reads mapped a failed response to an empty list. So every `catch { keep the last known state }`
in the hook was dead code and a failed read looked like "nothing there".

1. **Empty list said "Nothing needs you today" while loading and when reads failed.** Home showed
   it on first paint, before any read answered, and when they had failed. The hook now
   reports `loadState` (`loading` until each read this stage needs has answered for this stage,
   `failed` when one failed, else `ready`; `todayLoadState`), and `TodayList` shows
   (`todayListNote`): "Checking what's due today…" / "We couldn't check what's due today just now.
   Check your connection." / rows plus "Some of today's items couldn't be loaded just now."
   "Nothing needs you today" only when every read answered.
2. **A failed refresh wiped urgent and same-day rows.** Results (urgent / flagged), today's visit,
   doctor notes and setup now keep their last state when their read fails.
3. **IVF: a failed refresh of the two-week-wait log removed the "call 144 / your clinic now" row.** Kept now.
4. **Medicines: when today's dose ticks could not be read, every medicine read as due** (and when the
   list could not be read, none). The last rows are kept now.
5. **Contraception: when the pill ticks could not be read, Home said "Today's pill not ticked yet"**
   while the card showed "—". No pill row then.
6. **Postpartum: when vaccination records could not be read, Home told her to check the vaccine booklet.** Kept last rows now.
7. **Trying to conceive: a failed refresh of the log removed the test / temperature row** (and gave the
   Monday mood row). Kept now.
8. **Stage switch race: a read started for the previous stage, answering after the switch,
   overwrote the new stage's rows** (e.g. menstrual-cycle -> postpartum emptied the baby vaccine row).
   Answers for a stage no longer on screen are dropped.
9. **Midnight with Home open: rows tied to "today" were not re-worked out** (postpartum red flag from
   yesterday stayed after midnight; also pregnancy vaccines, postnatal check, menopause screenings,
   cervical / breast rows, IVF dates, TTC). Those memos now also depend on the local day; the IVF
   48-hour drop-off follows the minute tick instead of the medicines refresh (which no longer
   changes state when it fails).
10. **Long rows were cut on a phone.** Rows were a single truncated line; at phone width
    (~42 characters) the end of a longer label was lost, which is where "call 144 now" /
    "call your doctor" sits (e.g. "Heavy bleeding logged: call your doctor or 144 n…"). Rows now wrap.
    Layout only, no wording change.
11. Reads that failed are tried again on the 5-minute tick (results/visits, stage extras, IVF log)
    instead of waiting for new data.

## Tests

- `src/hooks/useTodaySignals.qa1222.test.tsx` (11): the hook with a mocked database: failed refreshes
  keep urgent result / visit / IVF 144 sign / TTC row; failed reads give no medicine, pill or baby
  vaccine row; loading -> ready, stage switch -> loading again; stage-switch race; midnight drop-off.
- `src/lib/todayItems.qa1222.test.ts` (8): `todayListNote`, `todayLoadState`, clock-change days and
  the 14-day late edge (the last two are regression checks, no fix behind them).
- `src/components/dashboard/TodayList.qa1222.test.tsx` (5): the empty / error states and the wrapping row.
- `src/pages/PatientDashboard.offline.test.tsx` (+1): Home passes the state to the list.

Against the pre-fix code (fixed source files stashed, new tests kept): 22 of the 25 new tests
fail, each on its own assertion (e.g. the IVF test: `expected null to be 'emergency'`). The 3 that
pass are the control case "ready and empty -> Nothing needs you today" and the two regression
checks (clock-change days, 14-day late edge), which have no fix behind them.

Gates: `npm run typecheck`, `npx vitest run`, `npx vite build`, all exit 0.

## New interface text (not medical, please check the tone)

- "Checking what's due today…"
- "We couldn't check what's due today just now. We'll try again in a few minutes." (wording from the review)
- "Some of today's items couldn't be loaded just now."

## Review of fd087d5a (PASS WITH FIXES) and the decisions taken

Fixes on the same branch:

1. **Kept rows had no maximum age.** A "medicine due" row kept after a failed read stayed after
   midnight. Medicine (due / running out) and baby vaccine rows now carry the local day they
   were worked out for, and Home drops them when the day changes. Both reads run again at midnight.
   The urgent lab, IVF sign and visit rows are kept as before. The doctor-note count (14 days) and the urgent-lab
   window are now worked out at render time from the stored times, so they move on while Home stays open (was O5).
2. **Missed pill on the first pill-free day** (FSRH: a miss in the last active week -> skip the
   break). On pack day `lastHormoneDay + 1` (day 22 of 21/7, day 25 of 24/4) Home and the card
   still ask "Yesterday's pill not ticked. Missed it?" until she answers. The other break days
   ask nothing, and the "today" row stays off in the break (`todayItems.ts`, `pillLog.ts
   yesterdayPillUnanswered`; the 24/4 day-25 line in `pillLog.test.ts` was updated to the decision).
3. The pill read's exception path clears the pill row, the same as a failed read.
4. Visits and doctor notes: a read that has not answered after 15 s counts as failed
   (`fetchJsonOrNull`, AbortController).
5. No retries of failed reads while the app is in the background. When it comes back to the
   foreground, failed reads are tried once.
6. Failed-state wording: "We couldn't check what's due today just now. We'll try again in a few minutes."
7. The IVF log read drops an answer for a stage no longer on screen. This guard is defensive:
   the IVF rows are already gated by stage, so no test can see it.

Decisions (reviewer's advice):

- **(a) Order inside the urgent group.** 144 / 143 rows come first (IVF emergency sign;
  postpartum chest pain, heavy bleeding, "doctor or 144 now", self-harm 143). The other "call
  now / today" warning-sign rows come next (IVF clinic sign, postpartum "doctor now" and
  "today" flags), then the critical lab row, then overdue contraception. The existing ranking
  test was updated (was O3).
- **(b) Urgent lab row for 30 days.** The row shows only for readings within 30 days of
  `date_recorded`, falling back to the upload date (`created_at`). A reading with no date stays
  urgent. Older ones stay in "results to talk to your doctor about" (`urgentLabTitles`, was O1).
- **(c) = fix 2** (was O2).
- **(d) Postpartum mood check counts from the birth.** Only an EPDS taken on or after the
  birth date counts. Before the first one, the first prompt comes 14 days after the birth;
  after that the existing cadence applies (every 14 days, monthly from week 13 as the mood card,
  ending after week 26). NICE CG192. With the birth date unknown, nothing changes (was O6).
  Interpretation to confirm: "then every 14 days" was read as "the existing cadence", which
  already switches to monthly from week 13.

Tests: `src/lib/todayItems.review1222.test.ts` (13) and `src/hooks/useTodaySignals.review1222.test.tsx` (6),
plus the two updated existing tests (ranking order, 24/4 day 25). Against fd087d5a (its three
source files restored): 17 fail. That is 15 of the 19 new tests plus both updated tests. The 4
new tests that pass are controls (contraception order unchanged, the old result still counted,
the postpartum cadence after a post-birth check, birth date unknown). Gates: typecheck, the
full vitest suite (4597 passed, 3 skipped) and the build all exit 0.

## Open points from the first pass (O1, O2, O3, O5 and O6 are settled above)

- **O1. Urgent lab row has no age limit.** A result the lab marked critical stays as
  "<test> marked urgent by the lab: call your doctor" at the top of Home for as long as it is the
  latest reading of that test, even years later (same rule as Records' list). Proposal: the urgent
  row only for readings dated in the last N days (e.g. 30); older ones stay in the flagged count. Needs sign-off.
- **O2. Missed pill on day 22 of a 21/7 pack.** Pack day 22 counts as the pill-free week, so
  "Yesterday's pill not ticked. Missed it?" does not show, although day 21 was an active pill (a
  missed pill in week 3 is the case where guidance changes, skip the break). The card has the same
  rule (`yesterdayPillUnanswered`), so Home and card agree; needs medical review before changing both.
- **O3. Order inside the urgent group.** A critical lab result ranks above a 144 row (IVF emergency
  sign, postpartum chest pain). This order is locked by an existing ranking test; proposal: 144 rows first.
- **O4. Lengths.** The IVF emergency row is 68 characters, over the 60-character row limit
  (reviewed wording, unchanged; it now wraps instead of being cut).
- **O5.** The 14-day doctor-note window is worked out when the notes load, not again at midnight (cosmetic).
- **O6.** An EPDS taken late in pregnancy counts for the first postpartum 2-week mood check.
- **O7.** The mood-check row reads the device copy of the EPDS history; if the account sync failed,
  "Take the 2-minute mood check" can show to someone who took it on another device (the card shows its own load error).

## Addendum 2026-12-22: postpartum mood check to 12 months (NICE CG192)

Reviewer note: NICE CG192 (Antenatal and postnatal mental health) covers the postnatal period up to
1 year after the birth, but after week 26 a postpartum user got no mood prompt at all.

- **Window.** `MOOD_CHECK_LAST_WEEK` (api/_lib/postnatal-check.ts) is now 52: every 14 days to
  week 12, monthly from week 13 until week 52 (whole weeks since the birth), nothing from week 53.
  Home's Today row and the stage page's "Quick mood check-in" card share this one helper, so they
  stay consistent. The card's self-harm and help lines are unchanged (shared HelpNumbers source).
- **Birth date unknown (O6 for the unknown case).** A postpartum user with no birth date no longer
  has an EPDS on file (possibly a pregnancy one) counted as the postpartum check: Home shows
  "Take the 2-minute mood check" with a quiet note "Add your baby's birth date for better timing".
  No other new wording.
- **Tests.** `src/lib/todayItems.mood12m.test.ts` (weeks 27, 40, 52 due; 53 none; unknown birth
  date), dashboard card at weeks 27/40/52 and none at 53, the row note in `TodayList`, and the
  updated week-26 test. Against main (source files restored): 14 fail; the week-53 and no-note
  controls pass. Gates: typecheck, full vitest (4613 passed, 3 skipped) and the build exit 0.
- **Review fix (95f1bf01).** The birth date stays `undefined` until the birth read answers; only a
  successful read with nothing on file counts as "unknown". While loading, and after a failed read
  with no earlier answer, there is no postpartum mood row (a failed read after a good one keeps the
  known date). Decision: with the birth date truly unknown the row stays after a check, as the
  add-the-birth-date nudge. Tests: `src/hooks/useTodaySignals.moodBirth.test.tsx` (loading, failed,
  failed after good, truly unknown) and one in `todayItems.mood12m.test.ts`; 3 fail on 95f1bf01.
  Gates: typecheck, full vitest (4618 passed, 3 skipped), build exit 0.
