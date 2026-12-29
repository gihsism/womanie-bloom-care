# End-to-end tests (Playwright)

There are two suites:

- **Local suite** (`e2e-local/`, `npm run e2e:local`): the production build
  on your machine with a fake API. No network, no database, no account.
  Run it before every merge.
- **Live smoke suite** (`e2e/`, `npm run e2e`): the deployed site with the
  real test account. Described from "Run" below.

## What runs where

| | Local suite (`e2e-local/`) | Live smoke suite (`e2e/`) |
|---|---|---|
| Run by hand | `npm run e2e:local` (builds first) | `npm run e2e` |
| Against | `dist/` served by `vite preview`, fake API in the browser | https://womanie.info (or `E2E_BASE_URL`) |
| GitHub Actions | `.github/workflows/e2e-local.yml`: every push to `main`, every pull request into `main`, and on demand | `.github/workflows/nightly-e2e.yml`: daily 05:30 UTC, and on demand |
| Secrets | none | `E2E_EMAIL`, `E2E_PASSWORD`, `TG_BOT_TOKEN`, `TG_CHAT_ID` |
| Type-checked by `npm run typecheck` | yes (`tsconfig.e2e.json`) | yes (`tsconfig.e2e.json`) |

`npm run typecheck` compiles both suites and both Playwright configs
(`tsconfig.e2e.json`, a separate step after `tsc -b`). It is deliberately
not a `tsc -b` reference: `npm run build`, which the Vercel deploy runs,
must not fail on a type error in a test. Run `npm run typecheck` after
editing a spec; Playwright itself only strips types and never reports them.

### The CI job (`e2e-local.yml`)

One job on `ubuntu-24.04`, no secrets: `npm ci`, Chromium from the
Actions cache (keyed on the `@playwright/test` version; on a miss
`npx playwright install --with-deps chromium`), `npm run typecheck`, then
`npm run e2e:local` (the full `npm run build` incl. the bundle-size budget,
then both projects, `phone-390` and `desktop`, 2 workers, no retries).
`TZ=Europe/Zurich` so the fixtures' "today" and the browser's today match
what you get on a Swiss laptop. A newer push to the same branch or PR
cancels a run still going. On failure the artifact
`e2e-local-report-<run id>-<attempt>` (14 days) holds `e2e-local/.report`
and `e2e-local/.results` (traces, screenshots); open it with
`npx playwright show-report <unzipped folder>/.report`. The data in it is
fixture data only.

To reproduce a CI failure locally:
`CI=true TZ=Europe/Zurich npm run e2e:local`.

## Local suite (no network, no live DB)

```sh
npm run e2e:local                                   # build, then run all (~2 min)
npx playwright test -c e2e-local/playwright.config.ts            # rerun without rebuilding
npx playwright test -c e2e-local/playwright.config.ts --project=phone-390 -g Pregnancy
npx playwright show-report e2e-local/.report        # last HTML report
```

To run the suite as if it were a given time of day (bugs that show only
just after midnight), shift the runner's clock and the pages' clock
together with `E2E_NOW` (local time in `TZ`; see `e2e-local/fake-now.mjs`):

```sh
TZ=Europe/Zurich E2E_NOW=2026-12-25T00:15 NODE_OPTIONS="--import ./e2e-local/fake-now.mjs" \
  npx playwright test -c e2e-local/playwright.config.ts
```

A spec whose rows say "2 h ago" or "today" pins its page clock
(`todayAt()` in `e2e-local/fixtures.ts` + `page.clock.install`) and builds
its rows from that same instant, never from the wall clock: on 2026-12-25
at 00:01-00:20 the baby and visit specs failed because their "earlier
today" rows were yesterday's.

Playwright is the repo's own `@playwright/test` devDependency (1.56.1, the
same version as in `~/.cache/womanie-ux/node_modules`). In an agent worktree,
symlink `node_modules` to the main checkout's; never install there. Chromium
must be installed once (`npx playwright install chromium`).

How it works: the config starts `vite preview` on `127.0.0.1:4179`
(`E2E_LOCAL_PORT` overrides) and serves `dist/`. It does not reuse a server
already on that port (another worktree's preview would serve its own build
to your tests); a busy port fails at start. Pick another `E2E_LOCAL_PORT`,
or set `E2E_REUSE_SERVER=1` to reuse one on purpose. `e2e-local/mock-api.ts`
answers every `/api/**` request in the browser: `/api/db` is a small
in-memory table store (filters, order, limit, insert/update/upsert/delete),
so a saved log or a ticked medicine can be read back; Ask AI streams a canned
answer; anything off `127.0.0.1` (fonts, Sentry) gets an empty 204. The
service worker is blocked so it cannot bypass the mocks. A request no
handler knows is recorded, and every test asserts there were none, so a new
endpoint shows up as a failure until it gets a fixture.

Fixtures: `e2e-local/fixtures/account.json` (one patient: a medicine, a lab
document with two results, two periods, an upcoming visit),
`fixtures/stages.json` (per-stage profile columns and the stage label) and
`fixtures/doctor.json` (one doctor, two patients; the mock answers
`/api/doctors/connections|day|patient|patient-trends` from these tables with
the server's gates: doctor role plus an approved connection).
Dates are tokens (`{{day:-12}}`, `{{at:5}}`, `{{min:90}}`) resolved against now.

Two projects: `phone-390` (390x844, touch) and `desktop` (1280x900). Tests
run in parallel; each starts from a fresh copy of the fixtures.

| File | Per life stage (all 9) |
|---|---|
| `journeys.spec.ts` | Home: log today (mood, save) and tick a medicine (0 -> 1 of 1, dose row written); Records -> Documents -> open the lab document -> Print / PDF view; Ask AI -> canned streamed answer; Visits -> next visit -> prep sheet -> Print (window.print called, toolbar hidden in print media); Me -> profile shows the email, life-stage picker shows the stage |
| `new-features.spec.ts` | Prep sheet: questions, medicines, results, plus the symptom diary only for menopause / post-menopause and the cycles + ovulation tests only for trying to conceive. Once: Ask AI "Ask my doctor about this" (saved to the next visit, or to the unscheduled list with no visit, and shown on the prep sheet); "Print this chat" (print page, no tab bar, toolbar hidden in print); baby Stats weekly summary -> print page; pregnancy Check-ups "Mark done" saved to `user_app_data`, then Undo |
| `round10.spec.ts` | Once: a critical result is the first Today row ("marked urgent by the lab"), the flagged count stays the Records total; Records lists flagged results once (no second "Results that need attention" card) with "20% below" relative to the limit, and Health Overview states "N of M latest results outside the lab's range" (no wellness %); a visit that started 5 minutes ago is still "Your next visit" on Visits |
| `lab-results.spec.ts` | Records Results with real-world reports (fixed dates, no new endpoints): a Swiss "Kalium 2,9" against "3,5–5,0" draws the range bar ("17% below"); glucose in mg/dL then mmol/L offers a 2-reading trend only on the mmol/L rows, and the "how results moved" card compares within mmol/L; the same report uploaded twice is listed once with no trend; panel page sparkline / "your readings" in the latest unit only; 320 px: no sideways scroll with a trend open, panels say open/closed, "Trend (2) for Glucose" for screen readers; in America/Los_Angeles a result dated 1 March shows 1 Mar on Records, the panel page and the printable health record |
| `doctor.spec.ts` | Doctor side, fake doctor in `fixtures/doctor.json` (`mockDoctor()`): Lena approved, Sara pending. Dashboard: "Your day" row with "New: 1 result out of range, 2 new documents" and the open question (her superseded high TSH is not counted), pending visit says "waiting for her approval", Appointments offers "Open chart" only for Lena, saved opening hours (Mon + Wed) show the other weekdays off, no sideways scroll. Chart: Before-the-visit card (24-hour time, medicines, mood, results, her question), "1 result out of range" on Summary, Trends sentences. Notes: write, then delete through the in-app dialog (Keep note, then Delete note; no browser dialog). Revoked doctor (no role row): sent to doctor login, chart never requested |
| `growth.spec.ts` | Once: baby Growth tab, WHO weight-for-age chart (five labelled percentile curves, latest-point sentence, neutral trend sentence); the one "Add a measurement" form: type a weight (0.5-25 kg check, kg/g) -> saved as `baby_growth` with `source: 'typed'`; weight + length + head -> one `baby_growth` record (one insert), then the Length and Head tabs show their WHO charts and cm sentences; photo of the scale (`/api/baby/scale-photo` mocked) pre-fills 4.62 kg, nothing saved until Save measurement, then `source: 'photo'`; unreadable photo message; sex unknown asks Girl/Boy first; no sideways scroll at 390 px; screenshots in the test output folder |
| `baby-logging.spec.ts` | Once: baby Feed quick log repeats her last bottle (or the other breast for as long as last time), Undo removes it, "Add a feed" opens with the last choices; breastfeeding and sleep timers survive a reload, start time can be corrected, Undo after saving brings the timer back, Discard timer; tap an entry's time to change it (a sleep keeps its length); nappy one tap + Undo + change time; Stats feeds / nappies / sleep per day with no judgement words; Growth list with the WHO percentile under each value; print summary with the three WHO charts and the measurement table (also in print media); no sideways scroll at 390 px; screenshots in the test output folder |
| `vaccines.spec.ts` | Once: baby Vaccines tab, BAG Swiss schedule 2026 in Due now or soon / Later / Done; "Mark done" with a date saves a `baby_vaccine` record with `data.dose` (e.g. `pcv-1`), Undo removes it; "Mark all 2 done" for a visit; remove a done mark; old free-text entries under Other vaccinations; visible BAG source link; no birth date -> asks for it, then dates; print summary vaccinations table (15 doses, done date, other vaccinations, source; also in print media); no sideways scroll at 390 px; screenshots in the test output folder |
| `baby-home.spec.ts` | Once: Home after birth, the baby card under the hero: last feed ("2h 05 ago · bottle 90 ml"), feeds and wet/dirty nappies today, next vaccine (BAG schedule), latest weight with its WHO percentile; each line opens its Baby tab; "Log feed" repeats the last feed, Undo removes it; a running breastfeeding / sleep timer shows a live clock and opens the Feed / Sleep tab (Log feed hidden while feeding); a baby with no entries (zeros, no Log feed, no weight line); no baby yet = no card, "Add your baby"; no sideways scroll at 390 px; screenshots in the test output folder |
| `baby-loading.spec.ts` | Once: `life_events` reads held back (a slow network): Home's baby hero says "Last feed …" and the card lines "…" (never "No feeds yet" / "None yet" / zeros), Baby Feed / Sleep / Nappy stats "…", Growth no "Add a weight" prompt, Vaccines no schedule (no false "due") until released, then the real numbers; print summary growth charts: every axis label at least 10 px at 390 px and in A4 print emulation (794 px, viewBox back to 640 x 210), same curves and points; screenshots in the test output folder |
| `baby-edge.spec.ts` | Once: a breastfeeding timer left running 9 h asks before saving ("This timer has been running for 9h 12m…", first tap only asks, "Save 9h 12m anyway" saves); a 20-minute timer saves in one tap; Sleep today counts only the part of a night sleep after midnight; "Last feed 5m ago" becomes "15m ago" with the Feed tab left open (page clock); bottle amount -30 refused with a message, 120 saved; 320 px phone: all six baby tabs without sideways scroll, every tab label fits, growth y-axis "12 kg" on one line, weight typed as "10 lb 3 oz" saved as 4621 g; screenshots in the test output folder |
| `visits.spec.ts` | Once: Home's "Visit today at …" row goes once the visit is over and tomorrow's visit turns into "Visit today" after midnight, with Home left open (page clock); a visit running across midnight (23:45, 60 min) is "Visit now, started at 23:45" on Home at 00:15, as Visits shows it "now", and goes at 00:46; device in Asia/Tokyo: Visits says "Tomorrow · 17:00 (Swiss time)" for a visit tomorrow 17:00 Swiss time and the prep sheet prints the same Swiss time, labelled, and Home's row says "Visit tomorrow at 17:00 (Swiss time)"; 320 px phone: Visits (doctor name not cut, actions under the visit) and the prep sheet (date under the test name) without sideways scroll; screenshots in the test output folder |
| `period-tracking.spec.ts` | Once: Home with the period 6 days late, "Log it if it started" -> flow Medium -> save logs a period starting today (`period_tracking`) and the late card and Today row go without leaving Home; day 2 of a running period logs no second one; calendar day buttons are named ("Sat 28 Nov, today, period", `aria-current=date`); removing her only period empties the calendar; a period added in an earlier month is saved with an end (no "seems longer than usual"); a period she never ended is closed when she starts the next one |
| `records-edits.spec.ts` | Once: Records -> Documents -> Rename saves the new name to `health_documents.ai_suggested_name`; a rename the server refuses says "Failed to rename." (never "Renamed") and keeps the old name |
| `edge-cases.spec.ts` | Every main page (Home, stage page, Records, Ask AI, Visits, Me, prep sheet) renders with no error screen and no console errors, for a brand-new empty account and for rows whose optional columns are null |
| `contrast.spec.ts` | Colour contrast in light and dark at 390 px only (skipped on `desktop`). Dark = `prefers-color-scheme: dark` plus the `.dark` class on `<html>`, so the `.dark` tokens and `dark:` utilities are checked even though the app does not switch to them yet. Screens: Home without a baby (Period tracking) and with one (After birth, Lou 10 weeks, an entry on every tab), Baby Feed / Sleep / Nappy / Stats / Growth / Vaccines, Records Results, Visits, Ask AI before and after an answer, Me. Fails on any axe `color-contrast` finding (4.5:1 text, 3:1 large text; no known exceptions here, unlike `a11y.spec.ts`), on SVG text (chart axis labels, cycle dial) below the same ratios, and on a form field (input, textarea, select trigger) whose outline is below 3:1 against what is around it (WCAG 1.4.11); each finding lists the colours and the ratio |
| `postpartum-stage.spec.ts` | The mother's after-birth page (/dashboard/stage, After birth): with an older child (Mia, ~2 years) saved before the new baby (Lou, 20 days) and no birth record, the hero says "2 weeks postpartum" and the check-in "Week 3 of 12" (counted from the youngest baby, as Home); 30 weeks after the birth with nothing ticked the milestones say "0/9 done", ticking the 6-week visit gives "1/9 done"; a birth date in the future shows "The birth date cannot be in the future." (alert, field marked invalid) and a valid one saves; the pelvic floor remove button names the time of the set; each lochia square is announced ("Day 2 (…): Light red", "Day 1 (…): no log"); 320 px phone with the birth-date form and the EPDS questions open: no sideways scroll; screenshot in the test output folder |
| `a11y.spec.ts` | axe-core (WCAG 2.0-2.2 A/AA) at 390 px only (skipped on `desktop`): Home, stage page, Records, Ask AI, Visits, prep sheet, Me and the Log sheet per stage; Ask AI error state; Rename dialog; doctor dashboard (all tabs incl. opening hours), chart Summary/Results/Trends, note form, delete-note confirm. Fails on any critical finding and on serious ones outside `KNOWN_SERIOUS`. Also checks focus: into the Rename/confirm dialog, back to the button that opened it on close, and onto the first revealed row after Today's "N more" |

Accessibility check (`a11y.spec.ts`): axe-core 4.14.1 is vendored as
`e2e-local/vendor/axe.min.js` (MPL-2.0, licence header kept) because the
repo has no axe dependency and agents may not `npm install`. To update it,
copy `node_modules/axe-core/axe.min.js` from any axe-core install. The same copy
runs in the jsdom component tests through `src/test/axe.ts`
(`expect(await axeViolations(container)).toEqual([])`; layout rules such as
contrast and target size are off there and stay in the browser suite). Known
serious findings that are not failures (`KNOWN_SERIOUS`), November 2026:
`color-contrast`, each of which needs a colour/design decision rather than a
markup fix: primary text on `bg-primary/10` chips (4.3:1: STRAW stage chip
on the menopause page, doctor dashboard chip), "Did you know?" in primary on
the pink tint (4.4:1, before-first-period page), cycle-calendar day numbers
in `secondary-foreground` on `bg-secondary/50` (3.25:1), IVF timeline
future/past phases faded with `opacity-40`/`opacity-60` (1.9-4.3:1), doctor
dashboard pending patient row at `opacity-70` (3.5:1); and `list` (Radix
Toast puts `<li role="status">` in its `<ol>`). Moderate findings
(`heading-order` on some cards) are not checked.

Bugs it has caught: a period row with no `cycle_length` froze the stage page
(endless loop) and crashed Home's cycle dial (fixed in `useStageProfile`).

**Rule: any new `/api` endpoint gets a fixture in the same commit.** Add a
`case` for it in `e2e-local/mock-api.ts` (or a `json` override in the test)
in the commit that adds the `fetch`, then run `npm run e2e:local`. Otherwise
every page that calls it fails on `expect(api.unhandled).toEqual([])`.
Only same-origin `/api/**` requests count; other hosts (Sentry ingest also
uses `/api/<id>/envelope/`) get an empty 204. Builds with or without
`VITE_SENTRY_DSN` in `.env.local` must both pass.

Adding a journey: add data to the fixture JSON if needed, use role/text
selectors as below, and finish with `expect(api.unhandled).toEqual([])` and
`expect(consoleErrors).toEqual([])`. No visual assertions (screenshots are
only taken on failure).

---

# Live smoke suite

A small smoke suite that drives the deployed app in a real browser and
guards the critical patient flows. Run it before (or right after) a deploy.
It is separate from `npm run build` and from the vitest unit tests.

## Run

```sh
npm run e2e                                    # against https://womanie.info
E2E_BASE_URL=https://<preview>.vercel.app npm run e2e   # against a preview
npx playwright test --project=desktop          # one project only
npm run e2e:report                             # open the last HTML report
```

First time on a machine: `npx playwright install chromium`.

## Account and password

All tests use the test account `ux-review@womanie.test` only (`E2E_EMAIL`
overrides the address; the nightly run sets it from a secret). The password
comes from `E2E_PASSWORD`, or else is read at runtime from
`~/.cache/womanie-ux/.pw`. It is typed only in `e2e/global-setup.ts`, which
runs outside Playwright's tracing, so it never appears in traces,
screenshots or reports. Never commit it.

Login sessions are saved in `e2e/.auth/` (git-ignored) and **reused while
they are still valid**: the server allows only 30 sign-in attempts per email
per day (UTC), shared with every other tool that uses this account. A normal
run costs one login (the iphone project logs out at the end; the desktop
session is kept). `E2E_FRESH_LOGIN=1` forces new logins. If setup fails with
`HTTP 429 Too many sign-in attempts`, wait for the time it reports.

## Hidden test doctor (booking on the live site)

`test-doctor@womanie.test` is a doctor only test accounts (emails ending
`@womanie.test`) see in Find a doctor and can book; real patients never
see her (`doctor_profiles.is_test_only`, migration 031). Set it up once per
database, with the URL in the environment (the script never reads
`.env.local`):

```
DATABASE_URL=... node scripts/apply-migration.mjs db/migrations/031_doctor_test_only.sql
DATABASE_URL=... node scripts/seed-test-doctor.mjs          # dry run
DATABASE_URL=... node scripts/seed-test-doctor.mjs --yes    # write
```

`TEST_DOCTOR_PASSWORD=...` also sets a password to sign in as her. Hours:
Mon-Fri 08:00-18:00 Swiss time, 30-minute visits, price 0.

## Nightly run (GitHub Actions)

`.github/workflows/nightly-e2e.yml` runs `npm run e2e` against
https://womanie.info every day at 05:30 UTC (and on demand: Actions ->
Nightly smoke (e2e) -> Run workflow). It needs four repository secrets:
`E2E_EMAIL`, `E2E_PASSWORD` (the test account) and `TG_BOT_TOKEN`,
`TG_CHAT_ID` (Telegram). On failure it uploads `e2e/.report` and
`e2e/.results` as the artifact `e2e-report-<run id>` (14 days) and sends a
Telegram message with the run link; open the report with
`npx playwright show-report <unzipped folder>`.

In CI every run logs in fresh (2 sign-ins: iphone + desktop) and
`e2e/global-teardown.ts` logs both sessions out at the end, so a session
cookie inside an uploaded trace is already dead (the repo is public).
`CI=true` also gives each test one retry.

## What it covers

Two projects: `iphone` (iPhone 15 viewport, touch, Chromium) and `desktop`
(Desktop Chrome). One worker, files in order, because the tests share one
account.

| File | Flow | Data it changes, and how it is cleaned up |
|---|---|---|
| `global-setup.ts` | Log in through the login form | — |
| `01-today.spec.ts` | Home (Today) loads with no console errors | none |
| `02-stage-and-log.spec.ts` | Me -> Life stage: switch to Period tracking (or Menopause), Home follows; on that stage open the Log sheet, tick a mood and a symptom, save, reopen, untick, save; switch back | `afterAll` restores today's mood/symptoms (or deletes today's row if there was none) and puts `profiles.life_stage` back, unless another tool changed it meanwhile |
| `03-new-flows.spec.ts` | (a) Find a Doctor -> profile -> book a next free time (first try 409) -> "Your visit is booked" -> Notifications "Booking confirmed", all doctor/booking APIs mocked in the browser; (b) pregnancy week 37: contraction timer with a fake clock (no banner for short ones, "building", "time to call" after ~52 min, offline save marked "not synced yet" then synced), Clear history; (c) menopause: HRT questions -> Add to Questions to bring (twice: second adds nothing) -> on the visit summary | (a) none; `afterAll` deletes the contractions the run created and the unscheduled questions list (if there was none before) and puts `profiles.life_stage` and `pregnancy_due_date` back |
| `04-chat.spec.ts` | Ask AI: one question, a streamed (`text/event-stream`) answer appears; Past chats -> delete that one chat (cancel, then confirm) | iphone only = 1 model call per run. The test deletes its own chat in the UI; `afterAll` deletes it by `conversation_id` if the test stopped earlier. Other chats on the account are never touched |
| `05-records-me.spec.ts` | Records -> Documents tab; Me -> Profile | none |
| `06-birth-plan-and-pill.spec.ts` | (a) pregnancy week 32: Birth plan -> tick a Feeding wish + note, "Saved" -> Print or save PDF -> the sheet shows wish, note, due date and footer; toolbar hidden in print media; (b) contraception: Missed-pill steps -> "Under 3 h" = late, still protected; "48 h or more" = missed with extra protection; "change pill type" closes the sheet | `afterAll` puts the `birth_plans` row back (deletes it if there was none) and `profiles.life_stage` / `pregnancy_due_date` |
| `99-logout.spec.ts` | Me -> Log out; session is gone, `/dashboard` sends you away | iphone only |

Other tools (design screenshots, UX sweeps) log in as the same account and
switch its life stage, so the stage-and-log group runs serially with one
retry, and it does not assume any particular stage on Home.

There is no doctor-side test here: no doctor test account exists, and the
suite does not create accounts. The doctor side is covered by the local
suite (`e2e-local/doctor.spec.ts`).

## Writing more tests

- Role and text selectors (`getByRole`, `getByText`, `getByTestId` for
  `me-row-*`), never CSS classes, never fixed sleeps (`waitForTimeout`).
- Anything a test creates is removed in `afterAll`, which runs even when
  the test fails. `e2e/helpers.ts` has `apiDb()` for the owner-scoped
  `/api/db` calls the app itself makes.
- Use the `test` / `expect` exported from `e2e/helpers.ts`; it adds the
  `consoleErrors` fixture.
