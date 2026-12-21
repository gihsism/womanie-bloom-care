// What to do after a late or missed pill, by pill type and hours late.
//
// Sources (the hour limits and steps below follow these, the stricter one
// where they differ; the leaflet in her own pack wins if it says something
// different). FSRH is listed first for history; the combined-pill steps
// follow the Swiss IENK flowchart of August 2026 further down (which is
// built on the same CoSRH / FSRH guidance):
//   - FSRH Clinical Guideline: Combined Hormonal Contraception (Jan 2019,
//     amended Oct 2023), "Missed pill rules" — late = less than 24 h late,
//     one pill missed = 24–48 h late, two or more missed = 48 h or more;
//     7 days of condoms after 2+ missed; week 1 -> consider emergency
//     contraception (EC), week 3 -> skip the pill-free break.
//   - FSRH Clinical Guideline: Progestogen-only Pills (Aug 2022, amended
//     30 Apr 2026 for UKMEC 2025; checked 2026-12-19: Tables 1 and 2
//     unchanged) — traditional POP (levonorgestrel / norethisterone) is missed
//     at more than 3 h late, desogestrel at more than 12 h late,
//     drospirenone 4 mg (24+4) at more than 24 h late. Take one pill now,
//     condoms for 48 h (drospirenone: 7 days); EC if there was sex without
//     a condom since the missed pill.
//   - FSRH (now CoSRH) CEU Guidance: Recommended Actions after Incorrect
//     Use of Combined Hormonal Contraception (2020, amended 2021) - the
//     week-by-week rules above; EC "should be considered if UPSI occurred
//     in the pill-free interval or in the first week"; one missed pill:
//     EC "not usually required but may need to be considered if pills have
//     been missed earlier in the packet or in the last week of the previous
//     packet". Vomiting / diarrhoea, combined pill: FSRH CHC 2019
//     (amended 2023) section 7.2.4, "follow the instructions for missed
//     pills if vomiting occurs within 3 hours of taking COC or severe
//     diarrhoea occurs for >24 hours" (Qlaira / Zoely leaflets allow 4 h -
//     the leaflet wins).
//   - Vomiting / diarrhoea, mini-pill (founder decision 2026-12-11; the app
//     used 3 h for every type before): FSRH POP 2022 (amended Apr 2026)
//     section 9.1 and Table 2 "Vomiting after the progestogen-only pill is
//     taken", the makers' times: drospirenone 3-4 hours, levonorgestrel
//     traditional POP 2 hours, norethisterone "Not stated. GDG suggest 2
//     hours as above", desogestrel 3-4 hours. "Another pill of the same
//     type should be taken as soon as possible. If this replacement tablet
//     is not taken within 3 hours (traditional POP), 12 hours (DSG POP) or
//     24 hours (DRSP POP) of the time at which the original pill was due,
//     missed pill rules should be followed." Section 9.2: "severe watery
//     diarrhoea soon after taking a POP" -> "take another pill of the same
//     type as soon as possible. There is no evidence as to how long after
//     pill consumption severe diarrhoea would affect absorption"; the time
//     of the replacement pill decides whether missed-pill rules apply.
//   - Drospirenone (FSRH POP 2022): EC if sex without a condom while
//     pills were missed and before 7 pills in a row were taken again;
//     missed in days 1-7 -> EC if sex without a condom in the 4
//     hormone-free days before the pack.
//   - Research library: CDC U.S. Selected Practice Recommendations for
//     Contraceptive Use 2024 (pmid 39106301; same 24 h / 48 h split, 7
//     days of condoms, skip the hormone-free days after week-3 misses, EC
//     after week-1 misses). Checked against all of the above on
//     2026-11-27. WHO Selected Practice Recommendations (4th ed., 3 Nov
//     2025, section "Management of missed COCs", read 2026-12-21) count
//     pills, not hours: for 30-35 ug ethinylestradiol pills, 1 or 2 active
//     pills missed (or a pack started 1-2 days late) = take one now, "No
//     additional contraceptive protection is needed"; 3 or more = condoms
//     "until she has taken active (hormonal) pills for 7 days in a row",
//     week 3 -> skip the inactive pills, week 1 + unprotected sex ->
//     "consider using emergency contraception"; pills with up to 20 ug:
//     2 or more missed already follow the 3-or-more steps. The app uses
//     the stricter IENK / CoSRH line (2 or more missed = 7 days of
//     condoms). The earlier note here said WHO used the same thresholds;
//     it does not.
//   - Swiss practice (guideline audit 2026-12-19, changed 2026-12-21):
//     IENK "Notfallkontrazeption bei hormoneller Verhütung. Einschätzung
//     des Schwangerschaftsrisikos bei fehlerhafter Anwendung einer
//     hormonellen Verhütungsmethode", © IENK / 8.2026 (ienk.ch), which
//     replaces the IENK / pharmaSuisse table of 2021 (that table had the
//     12-hour rule; the app used it until 2026-12-21). It "stützt sich auf
//     evidenzbasierte Empfehlungen des College of Sexual and Reproductive
//     Healthcare (CoSRH, ehemals FSRH)". Combined 21/7 pill, page 3:
//     "Zeit seit letzter Einnahme < 48 Stunden -> Niedriges Risiko,
//     Vergessene Tablette einnehmen" (i.e. less than 24 h late). 48 h or
//     more since the last pill: "1 Pille -> Niedriges Risiko*, Vergessene
//     Tablette einnehmen"; "2 bis 7 Pillen": week 1 "Hohes Risiko, Letzte
//     vergessene Tablette einnehmen + 7 Tage Barrieremethode"; week 2
//     "Niedriges Risiko*, Letzte vergessene Tablette einnehmen + 7 Tage
//     Barrieremethode"; week 3 "Niedriges Risiko*, Letzte vergessene
//     Tablette einnehmen, ohne Pause nächste Packung anschliessen + 7 Tage
//     Barrieremethode"; "> 7 Pillen -> Hohes Risiko, Neue Packung beginnen
//     + 7 Tage Barrieremethode". "* Niedriges Risiko nur bei korrekter
//     Einnahme in den letzten 7 Tagen bzw. in den 7 Tagen vor der Pause."
//     Notes: the break lasts at most 7 days; a pack restarted 24 h or more
//     late after the break counts as high risk. "Wird das
//     Schwangerschaftsrisiko als hoch eingestuft, wird eine
//     Notfallkontrazeption (NK) empfohlen", and "Im Zweifelsfall und auf
//     Wunsch der betroffenen Person wird die Abgabe der NK immer
//     empfohlen." Desogestrel, page 4: "< 36 Stunden" since the last pill
//     = low risk; 36 h or more = high risk, "Letzte vergessene Tablette
//     einnehmen + 7 Tage Barrieremethode" (so still 12 h late, and 7 days
//     of condoms where FSRH says 48 h). Page 2: levonorgestrel first
//     choice for anyone on hormonal contraception; after ulipristal pause
//     the method for 5 days, then 7 more days of condoms; copper IUD
//     within 5 days is the most effective EC. IENK recommendations May
//     2026 (IENK-Empfehlungen-2026.pdf) say the same about the EC choice.
//     In Switzerland the emergency pill is sold in pharmacies without a
//     prescription after a short talk with the pharmacist; a copper IUD
//     fitted by a doctor within 5 days is the most effective EC.
//
//   - Combined pill with 24 hormone pills + 4 without ("combined-24-4",
//     added 2026-12-21, follow-up NB 4 of the guideline audit 2026-12-19;
//     before, these packs were handled as 21/7, so pack days 22-24, which
//     hold hormones, got the break-week result). Neither guideline charts
//     it: IENK 8.2026 p. 3 covers "Kombinierte orale
//     Einphasenkontrazeptiva im Schema 21/7" and says "Das Vorgehen bei
//     vergessener Einnahme weiterer oraler Kontrazeptiva (z. B.
//     Mehrphasenpräparate, Präparate mit Placebotabletten) ist hier nicht
//     dargestellt; hierzu ist die jeweilige Fachinformation zu
//     konsultieren." FSRH CEU 2020 (amended 2021) "does not apply to
//     Eloine® (24/4 regimen EE/drospirenone), Zoely® (24/4 regimen
//     estradiol/ nomegestrol acetate)"; FSRH CHC 2019 (amended 2023) 8.1:
//     "Providers should refer women who use these brands to the advice given
//     on the label." So the app follows the Swiss product information, the
//     stricter one where the leaflets differ, inside the IENK chart's
//     structure (week 1 high risk, more than 7 missed = new pack, late
//     restart after the break = high risk, EC recommended when high risk,
//     "Im Zweifelsfall ... immer empfohlen"). Sources (re-cited after the
//     medical review of 2026-12-21):
//       * Swiss patient leaflet (Patienteninformation) for ethinylestradiol
//         20 ug / drospirenone 3 mg 24+4 (YAZ / Eloine, arzneimittelinfo.ch,
//         "Diese Packungsbeilage wurde im August 2021 letztmals durch die
//         Arzneimittelbehörde (Swissmedic) geprüft"): "Wenn Sie den üblichen
//         Einnahmezeitpunkt um weniger als 12 Stunden überschritten haben,
//         ist die Zuverlässigkeit der Pille" [noch gegeben]; "Wenn Sie die
//         Einnahme der Filmtablette um mehr als 12 Stunden versäumt haben,
//         ist möglicherweise kein vollständiger" [Schutz mehr gegeben];
//         days 1-7: "Hat in der Woche, bevor Sie die Einnahme vergessen
//         haben, bereits ein Geschlechtsverkehr stattgefunden, besteht die"
//         [Möglichkeit einer Schwangerschaft].
//       * Swiss patient leaflet for estradiol / nomegestrol acetate 24+4
//         (Zoely, swissmedicinfo.ch authNr 61355, "im Januar 2025 letztmals
//         durch die Arzneimittelbehörde (Swissmedic) geprüft"): "Wenn der
//         Einnahmezeitpunkt um 12 Stunden oder mehr überschritten wurde, sind
//         Sie möglicherweise nicht mehr zuverlässig vor einer Schwangerschaft
//         geschützt"; "1.-7. Einnahmetag ... Hatten Sie in der Woche, bevor
//         Sie die Tabletten vergessen haben, Geschlechtsverkehr, so besteht
//         die Möglichkeit, dass Sie schwanger geworden sind"; "8.-17." and
//         "18.-24. Einnahmetag ... Sie lassen die gelben Placebotabletten
//         aus" (Möglichkeit 1). The same option covers it.
//       * The Swiss professional information (Fachinformation) of the same
//         drospirenone 24+4 pill, as quoted below (it needs a login on
//         compendium.ch; the same text is public on ch.oddb.org): "Wird die Einnahme mehr als
//     12 Stunden über den üblichen Zeitpunkt hinaus vergessen, ist der
//     Konzeptionsschutz möglicherweise reduziert"; "Die Einnahme darf nicht
//     für länger als 7 Tage unterbrochen werden (das empfohlene
//     hormonfreie Intervall beträgt 4 Tage)"; "1.-7. Einnahmetag: ...
//     Während der folgenden 7 Tage ist zusätzlich eine nicht-hormonale
//     Methode der Kontrazeption anzuwenden. Hat in den vorangegangenen 7
//     Tagen Geschlechtsverkehr stattgefunden, muss die Möglichkeit einer
//     Schwangerschaft berücksichtigt werden"; "8.-14. Einnahmetag: ...
//     Vorausgesetzt, dass an den 7 vorangegangenen Tagen eine regelmässige
//     Einnahme erfolgte, ist keine zusätzliche kontrazeptive Massnahme
//     erforderlich. War dies nicht der Fall oder wurde mehr als 1
//     Filmtablette vergessen, sind während der nächsten 7 Tage zusätzlich
//     nicht-hormonale Methoden der Kontrazeption anzuwenden"; "15.-24.
//     Einnahmetag: Es besteht wegen des bevorstehenden Placebo-Intervalls
//     ein erhöhtes Schwangerschaftsrisiko" -> "Die 4 Placebo-Filmtabletten
//     aus der letzten Reihe werden nicht eingenommen. Mit der Einnahme aus
//     der nächsten Packung ist unmittelbar nach Einnahme der letzten
//     wirkstoffhaltigen Filmtablette zu beginnen" (no extra protection if
//     the 7 days before were regular, otherwise 7 days). The UK / German
//     labels of the same pills (Eloine / YAZ SmPC) and Zoely (UK SmPC,
//     days 1-7 / 8-17 / 18-24) say 24 hours; the app keeps the Swiss 12
//     hours (stricter, Swiss-first). App decisions, all the cautious side:
//       * missed at 12 h late or more (the leaflet says "mehr als 12");
//         two or more missed at 36 h (the next pill is then 12 h late too);
//         more than 7 missed at 7 x 24 + 12 = 180 h;
//       * weeks: 1 = days 1-7, 2 = days 8-14, 3 = days 15-24 (the leaflet's
//         ranges; Zoely's last range 18-24 lies inside 15-24, so skipping
//         the 4 pills without hormones from day 15 covers both);
//       * EC after a high-risk miss: the leaflets say pregnancy is possible
//         after sex in the week before; EC works within 5 days, so (as for
//         21/7) "last 5 days" = EC recommended, and 6-7 days ago = ask a
//         pharmacist (review fix 2, 2026-12-21);
//       * one missed pill in days 1-7: high risk (leaflet: 7 days of condoms
//         and pregnancy possible after sex in the 7 days before), EC
//         recommended; in days 15-24: skip the 4 pills without hormones
//         (FSRH's rule for the week before the hormone-free interval:
//         "If 2 or more pills missed in the 7 days prior to a scheduled HFI,
//         omit the HFI", here already for one pill, as the leaflet says);
//       * late restart: the next pack's day 1 is 12 h or more overdue (a
//         missed week-1 pill by the leaflet), see lateRestartHours;
//       * vomiting: "within 3 to 4 hours" (leaflet), the app uses 4 h.
//
// Plain language, no brand names. Never a diagnosis: every result ends
// with "if unsure, ask your pharmacist or doctor".

export type PillType = 'combined' | 'combined-24-4' | 'pop-traditional' | 'pop-desogestrel' | 'pop-drospirenone';

/** Both combined regimens (21/7 and 24/4). Saved 'combined' stays 21/7: the id never changed. */
export function isCombinedPill(t: PillType): t is 'combined' | 'combined-24-4' {
  return t === 'combined' || t === 'combined-24-4';
}

export const PILL_TYPES: { id: PillType; label: string; hint: string }[] = [
  { id: 'combined', label: 'Combined pill (21 + 7)', hint: 'Oestrogen + progestogen, 21 hormone pills then a 7-day break (or 7 pills without hormones)' },
  { id: 'combined-24-4', label: 'Combined pill (24 + 4)', hint: 'Oestrogen + progestogen, 24 hormone pills then 4 without, 12-hour window' },
  { id: 'pop-desogestrel', label: 'Mini-pill (desogestrel)', hint: 'Progestogen-only, taken every day, 12-hour window' },
  { id: 'pop-drospirenone', label: 'Mini-pill (drospirenone)', hint: 'Progestogen-only, 24 hormone pills + 4 without, 24-hour window' },
  { id: 'pop-traditional', label: 'Mini-pill (older type)', hint: 'Levonorgestrel or norethisterone, 3-hour window' },
];

export const DEFAULT_PILL_TYPE: PillType = 'combined';

export function isPillType(v: unknown): v is PillType {
  return typeof v === 'string' && PILL_TYPES.some(t => t.id === v);
}

/** Hours late after which the pill counts as missed (combined: 24 h, IENK 8.2026 "< 48 Stunden" since the last pill, same as FSRH). */
export const MISSED_AFTER_HOURS: Record<PillType, number> = {
  combined: 24,
  // Swiss Fachinformation (24+4): "mehr als 12 Stunden" late = protection may be reduced (see the header).
  'combined-24-4': 12,
  'pop-traditional': 3,
  'pop-desogestrel': 12,
  'pop-drospirenone': 24,
};

/** Pack days that hold hormone pills (the rest are a break / hormone-free pills). */
export const ACTIVE_DAYS: Record<PillType, number> = {
  combined: 21,
  'combined-24-4': 24,
  'pop-traditional': 28,
  'pop-desogestrel': 28,
  'pop-drospirenone': 24,
};

/** Combined pill: this many hours late = 8 pills or more past their 24 h window = "> 7 Pillen" (IENK 8.2026 p. 3). */
export const COMBINED_MORE_THAN_7_HOURS = 8 * 24;

/** Combined 24/4 (12-hour window): the 8th pill in a row is 12 h late at 7 x 24 + 12 = 180 h = more than 7 missed (app decision, see the header). */
export const COMBINED_24_4_MORE_THAN_7_HOURS = 7 * 24 + 12;

/** Hours late from which a combined pill counts as more than 7 missed (21/7: 192 h; 24/4: 180 h). */
export function moreThan7Hours(pillType: 'combined' | 'combined-24-4'): number {
  return pillType === 'combined-24-4' ? COMBINED_24_4_MORE_THAN_7_HOURS : COMBINED_MORE_THAN_7_HOURS;
}

export type LateLevel =
  | 'not-late'       // not due yet / on time
  | 'late'           // late but still protected
  | 'missed'         // past the window (combined: one pill)
  | 'missed-2plus'   // combined only: 48 h or more late = two or more pills missed (IENK 8.2026)
  | 'missed-8plus'   // combined only: 192 h (8 days) or more late = more than 7 pills missed (IENK "> 7 Pillen")
  | 'late-restart'   // combined only: a break-day pill so late that the next pack's day 1 is 24 h or more overdue (IENK p. 3)
  | 'break';         // the missed pill was a break / hormone-free pill

/**
 * Combined 21/7 pill, break day (pack day 22-28): hours late from which the
 * NEXT pack counts as restarted 24 h or more late. IENK 8.2026 p. 3,
 * "Hinweise": "Die hormonfreie Pause dauert max. 7 Tage. Wird die Einnahme
 * nach der Pause um ≥ 24 Stunden verspätet wieder begonnen (≥ 9 vollständige
 * Tage seit Einnahme der letzten aktiven Pille), gilt bei ungeschütztem
 * Geschlechtsverkehr das Schwangerschaftsrisiko als hoch."
 * Arithmetic: pack day d is due (d - 21) x 24 h after the last active pill
 * (day 21); the next pack's day 1 (= pack day 29) is due 8 x 24 = 192 h after
 * it. Hours late h on day d = (d - 21) x 24 + h since the last active pill;
 * that is >= 9 full days (216 h, i.e. day 1 >= 24 h overdue) exactly when
 * h >= (30 - d) x 24: day 22 -> 192 h, 23 -> 168, 24 -> 144, 25 -> 120,
 * 26 -> 96, 27 -> 72, 28 -> 48. Returns null outside the break.
 */
export function combinedLateRestartHours(packDay: number | null | undefined): number | null {
  return lateRestartHours('combined', packDay);
}

/**
 * Same threshold for any pack with hormone-free days at the end (combined
 * 21/7: days 22-28; combined 24/4 and drospirenone 24/4: days 25-28): hours
 * late on that day from which the next pack's day 1 (pack day 29) is
 * overdue by the type's grace time. Day 1 of the next pack is due
 * (29 - day) x 24 h after the pill of that day was due (nextPackDueHours).
 *   - combined 21/7 and drospirenone: 24 h overdue -> (30 - day) x 24.
 *     Drospirenone is an app decision (IENK has no chart for it; the
 *     cautious choice is the same 24 h, its own missed-pill window).
 *   - combined 24/4 (added 2026-12-21): 12 h overdue -> (29 - day) x 24 + 12
 *     (day 25 -> 108 h, 26 -> 84, 27 -> 60, 28 -> 36). Derived like the
 *     21/7 rule: on pack day d the last hormone pill (day 24) was taken
 *     (d - 24) x 24 h before the missed pill was due, so h hours late is
 *     (d - 24) x 24 + h since the last hormone pill; the next pack's day 1
 *     is due 5 x 24 = 120 h after it; overdue by 12 h or more exactly when
 *     (d - 24) x 24 + h >= 132, i.e. h >= (29 - d) x 24 + 12. With IENK's
 *     24 h it would be (30 - d) x 24, the 21/7 formula; the app uses the
 *     Swiss 24+4 leaflet's 12-hour window, because a day-1 pill 12 h or more
 *     late is a missed pill in days 1-7 there (7 days of condoms, pregnancy
 *     possible after sex in the 7 days before) - see the header.
 * Null on a hormone-pill day, a pack with no break, or no pack day.
 */
export function lateRestartHours(pillType: PillType, packDay: number | null | undefined): number | null {
  const due = nextPackDueHours(pillType, packDay);
  if (due == null) return null;
  return due + (pillType === 'combined-24-4' ? 12 : 24);
}

/** Hours late on a break day from which the next pack's day 1 is due or overdue, (29 - day) x 24; null outside a break. */
export function nextPackDueHours(pillType: PillType, packDay: number | null | undefined): number | null {
  if (pillType !== 'combined' && pillType !== 'combined-24-4' && pillType !== 'pop-drospirenone') return null;
  if (packDay == null || packDay <= ACTIVE_DAYS[pillType] || packDay > 28) return null;
  return (29 - packDay) * 24;
}

/** Whole days the next pack is overdue (at least 1) for a combined break-day pill this late. */
export function nextPackDaysLate(hoursLate: number, packDay: number): number {
  return Math.max(1, Math.floor((hoursLate - (29 - packDay) * 24) / 24));
}

export function classifyLate(pillType: PillType, hoursLate: number, packDay?: number | null): LateLevel {
  // Combined pill, break day (22-28): late enough that the next pack's day 1
  // is 24 h or more overdue = a late restart, high risk (IENK p. 3, see
  // combinedLateRestartHours). This also covers 192 h or more from a break
  // day: the next pack is days late, not "more than 7 pills in a row".
  // Combined 24/4: the same, from its own threshold (next pack's day 1 is
  // 12 h or more overdue, see lateRestartHours).
  const restartAt = isCombinedPill(pillType) ? lateRestartHours(pillType, packDay) : null;
  if (restartAt != null && Number.isFinite(hoursLate) && hoursLate >= restartAt) return 'late-restart';
  // Drospirenone 24/4 (app decision, IENK silent): the same point counts as
  // a missed pill (its next pack's first hormone pill is 24 h or more late).
  const drspRestartAt = pillType === 'pop-drospirenone' ? lateRestartHours(pillType, packDay) : null;
  if (drspRestartAt != null && Number.isFinite(hoursLate) && hoursLate >= drspRestartAt) return 'missed';
  // 192 h late or more on a combined hormone-pill day is more than 7 missed.
  // Combined 24/4: 180 h (see moreThan7Hours).
  if (isCombinedPill(pillType) && Number.isFinite(hoursLate) && hoursLate >= moreThan7Hours(pillType)) return 'missed-8plus';
  if (packDay != null && packDay > ACTIVE_DAYS[pillType]) return 'break';
  if (!Number.isFinite(hoursLate) || hoursLate <= 0) return 'not-late';
  const limit = MISSED_AFTER_HOURS[pillType];
  // Combined (IENK 8.2026): "< 48 Stunden" since the last pill = late, so
  // 24 h late or more = one missed; 48 h late or more = two or more missed.
  // Real hours (not the sheet's button hours, which stop at 60): 192 h
  // late or more means more than 7 pills missed, IENK p. 3 "> 7 Pillen ->
  // Hohes Risiko, Neue Packung beginnen + 7 Tage Barrieremethode" (the
  // independent review's note of 2026-12-21).
  if (pillType === 'combined') {
    if (hoursLate < limit) return 'late';
    if (hoursLate >= COMBINED_MORE_THAN_7_HOURS) return 'missed-8plus';
    return hoursLate >= 2 * limit ? 'missed-2plus' : 'missed';
  }
  // Combined 24/4 (Swiss Fachinformation, 12-hour window): 12 h late or more
  // = one missed; 36 h or more = the next pill is 12 h late too = two or
  // more ("mehr als 1 Filmtablette vergessen"); 180 h = more than 7.
  if (pillType === 'combined-24-4') {
    if (hoursLate < limit) return 'late';
    if (hoursLate >= COMBINED_24_4_MORE_THAN_7_HOURS) return 'missed-8plus';
    return hoursLate >= 24 + limit ? 'missed-2plus' : 'missed';
  }
  // Desogestrel (IENK 8.2026 p. 4): "< 36 Stunden" since the last pill =
  // low risk, so 12 h late or more = missed (FSRH POP: "more than 12").
  if (pillType === 'pop-desogestrel') return hoursLate >= limit ? 'missed' : 'late';
  // Other mini-pills: "more than 3 / 24 hours late" (FSRH POP).
  return hoursLate > limit ? 'missed' : 'late';
}

/**
 * Vomiting within this many hours of a pill means it may not have been
 * absorbed (see the header): combined 3 h (FSRH CHC 2019 7.2.4); mini-pill
 * per FSRH POP 2022 Table 2, traditional 2 h, desogestrel and drospirenone
 * "3-4 hours". For the 3-4 hour range this returns the upper end, so the app
 * never tells someone a pill is safe while the guideline's range still
 * covers it. The wording shown to her is VOMIT_WINDOW_TEXT (the range as
 * FSRH gives it).
 */
export function vomitWindowHours(pillType: PillType): number {
  return VOMIT_WINDOW_MAX_HOURS[pillType];
}

const VOMIT_WINDOW_MAX_HOURS: Record<PillType, number> = {
  combined: 3,
  // 24+4 leaflets (Eloine / YAZ CH and UK, Zoely UK): "within 3 to 4 hours"; upper end.
  'combined-24-4': 4,
  'pop-traditional': 2,
  'pop-desogestrel': 4,
  'pop-drospirenone': 4,
};

/** The vomiting window as the guideline words it ("2 hours", "3–4 hours"). */
export const VOMIT_WINDOW_TEXT: Record<PillType, string> = {
  combined: '3 hours',
  'combined-24-4': '3–4 hours',
  'pop-traditional': '2 hours',
  'pop-desogestrel': '3–4 hours',
  'pop-drospirenone': '3–4 hours',
};

/**
 * What to do after vomiting or severe diarrhoea, per pill type, in the
 * guideline's terms (FSRH CHC 2019 7.2.4 for the combined pill; FSRH POP
 * 2022 9.1, 9.2 and Table 2 for mini-pills).
 */
export function sicknessRule(pillType: PillType): string {
  if (pillType === 'combined') {
    return 'Vomiting within 3 hours of a pill, or severe diarrhoea for more than 24 hours, counts like a missed pill: follow the missed-pill steps.';
  }
  if (pillType === 'combined-24-4') {
    // Swiss Fachinformation 24+4: "Bei schweren gastrointestinalen Störungen" absorption may be incomplete; vomiting within 3-4 h -> missed-tablet advice.
    return 'Vomiting within 3–4 hours of a hormone pill, or severe diarrhoea, counts like a missed pill: follow the missed-pill steps.';
  }
  const replaceBy = MISSED_AFTER_HOURS[pillType];
  return `If you vomit within ${VOMIT_WINDOW_TEXT[pillType]} of a pill, or have severe watery diarrhoea soon after one, take another pill of the same type as soon as possible. If that extra pill is taken more than ${replaceBy} hours after your usual time, follow the missed-pill steps.`;
}

/**
 * The visible label for the Swiss rule for the combined pill (guideline
 * audit 2026-12-19, changed 2026-12-21: the 2021 table's 12-hour rule was
 * replaced by the IENK flowchart of August 2026, see the header).
 */
export const SWISS_COMBINED_SOURCE = 'IENK, August 2026';

/** Shown under "Your next pack is late" (combined pill, IENK p. 3 note) instead of the late / missed hour rule. */
export const COMBINED_BREAK_RULE_LINE =
  `Combined pill: the break lasts at most 7 days; starting the next pack 24 hours late or more (9 days or more since your last hormone pill) is high risk (Swiss pharmacists' guidance, ${SWISS_COMBINED_SOURCE}).`;

/** Break-day pill, "48 h to under 8 days" picked: the next pack may already be a day or more late (the button cannot tell). */
export const NEXT_PACK_MAYBE_LATE_LINE =
  'If your next pack should have started a day or more ago: start it now, use condoms for 7 days; if you had sex without a condom in the last 5 days, emergency contraception is recommended.';

/** Break-day pill shown with the conditional next-pack line (instead of "does not change your protection"). */
export const BREAK_PILL_NO_HORMONES_STEP = 'This pill has no hormones; what matters is when your next pack starts.';

/** Break-day pill, next pack due now or overdue by less than a day. */
export const NEXT_PACK_DUE_STEP = 'Your next pack should have started: take its first pill now.';

/** The visible label for the 24 + 4 combined pill's rule (Swiss leaflet, see the header). */
export const SWISS_24_4_SOURCE = 'Swiss pill leaflet for 24 + 4 pills';

/** Shown on every 24 + 4 combined late / missed result. */
export const COMBINED_24_4_RULE_LINE =
  `Combined pill with 24 hormone pills + 4 without: less than 12 hours late is a late pill; 12 hours late or more is a missed one (${SWISS_24_4_SOURCE}; the Swiss pharmacists' guidance, ${SWISS_COMBINED_SOURCE}, covers 21 + 7 pills only and refers to the leaflet). If your leaflet gives a different time, ask your pharmacist.`;

/** Shown under "Your next pack is late" for a 24 + 4 combined pill. */
export const COMBINED_24_4_BREAK_RULE_LINE =
  `Combined pill with 24 hormone pills + 4 without: the break lasts 4 days; starting the next pack 12 hours late or more counts like a missed pill in the first week, which is high risk (${SWISS_24_4_SOURCE}).`;

/** Break-day pill of a 24 + 4 combined pack, "48 h to under 8 days" picked: the next pack may already be 12 hours or more late. */
export const NEXT_PACK_MAYBE_LATE_LINE_24_4 =
  'If your next pack should have started 12 hours or more ago: start it now, use condoms for 7 days. If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist (pregnancy is possible).';

/** Combined 24/4, high-risk miss (review fix 2, 2026-12-21): EC within 5 days; the leaflets' week before -> 6-7 days ask a pharmacist. */
export const EC_WEEK1_24_4 =
  'If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist (pregnancy is possible).';

/** Shown on every combined-pill late / missed result: the hour rule and its source. */
export const COMBINED_RULE_LINE =
  `Combined pill: less than 24 hours late (less than 48 hours since your last pill) is a late pill; 24 hours late or more is a missed one (Swiss pharmacists' guidance, ${SWISS_COMBINED_SOURCE}, the same as UK guidance). Some pill leaflets give a shorter time: if yours does, ask your pharmacist.`;

/** The sources line under the guidance (plain names, no links needed on paper). */
export const SOURCES_LINE =
  `Based on: the Swiss pharmacists' guidance (${SWISS_COMBINED_SOURCE}, "Notfallkontrazeption bei hormoneller Verhütung") and Swiss pill leaflets (for 24 + 4 combined pills, which that guidance does not cover), FSRH (UK) missed-pill guidance for progestogen-only pills, and the CDC U.S. Selected Practice Recommendations for Contraceptive Use (2024). Where the Swiss and UK guidance differ, the app uses the stricter one (for the desogestrel mini-pill, 7 days of condoms instead of 2). Your own pill leaflet may give a shorter time.`;

/**
 * Ring and patch (changed 2026-12-21, guideline audit 2026-12-19 open item;
 * before, the app kept the stricter leaflet limits: ring out under 3 hours,
 * patch off under 24 hours). The app is Swiss-first and follows the Swiss
 * IENK flowchart, as it does for the pill: IENK "Notfallkontrazeption bei
 * hormoneller Verhütung", © IENK / 8.2026, built on CoSRH (formerly FSRH)
 * CEU "Recommended Actions after Incorrect Use of Combined Hormonal
 * Contraception" (2020, amended 2021), which allows the same 48 hours. IENK
 * "kann von den Angaben der Schweizer Fachinformation abweichen", so every
 * ring / patch result also says the leaflet may be stricter.
 *
 * Vaginal ring, pages 5-6 ("Verhütungsring", sex in the last 5 days):
 *   1. "Ring ausserhalb der Vagina": "Verweildauer Ring ausserhalb Vagina
 *      < 48 Stunden -> Niedriges Risiko*, Ring einsetzen". "≥ 48 Stunden ->
 *      Anwendungswoche?": "Woche 1 -> Hohes Risiko, Ring einsetzen + 7 Tage
 *      Barrieremethode"; "Woche 2 -> Niedriges Risiko*, Ring einsetzen + 7
 *      Tage Barrieremethode"; "Woche 3 -> Niedriges Risiko*, Ring einsetzen,
 *      ohne Pause nächste Packung anschliessen + 7 Tage Barrieremethode".
 *      "* Niedriges Risiko nur bei korrekter Anwendung in den letzten 7
 *      Tagen bzw. in den 7 Tagen vor der Pause."
 *   2. "Verlängerung der Tragedauer desselben Vaginalrings": "> 3 aber ≤ 4
 *      Wochen -> Niedriges Risiko*, Ring entfernen und Pause beginnen ODER
 *      neuen Ring einsetzen und ohne Pause fortfahren"; "> 4 aber ≤ 5 Wochen
 *      -> Niedriges Risiko*, Neuen Ring einsetzen und ohne Pause fortfahren
 *      + 7 Tage Barrieremethode"; "> 5 Wochen -> Hohes Risiko, Neuen Ring
 *      einsetzen und ohne Pause fortfahren + 7 Tage Barrieremethode". "*
 *      Niedriges Risiko nur bei korrekter Anwendung in den letzten 7 Tagen."
 *   3. "Verlängerung der Anwendungspause": "< 24 Stunden (< 8 Tage seit
 *      Beginn der Pause) -> Niedriges Risiko, Neuen Ring einsetzen"; "≥ 24
 *      Stunden (≥ 8 Tage seit Beginn der Pause) -> Hohes Risiko, Neuen Ring
 *      einsetzen + 7 Tage Barrieremethode".
 * Patch, page 7 ("Verhütungspflaster"): "Dauer Pflaster abgelöst oder
 *   Wechsel verspätet < 48 Stunden -> Niedriges Risiko*, Neues Pflaster
 *   aufkleben". "≥ 48 Stunden": "Woche 1 -> Hohes Risiko, Neues Pflaster
 *   aufkleben + 7 Tage Barrieremethode"; "Woche 2 -> Niedriges Risiko*, Neues
 *   Pflaster aufkleben + 7 Tage Barrieremethode"; "Woche 3 -> Niedriges
 *   Risiko*, Neues Pflaster aus nächster Packung aufkleben, ohne Pause
 *   fortfahren + 7 Tage Barrieremethode". Note: a new patch put on "≥ 24
 *   Stunden verspätet (≥ 8 vollständige Tage seit Entfernung des letzten
 *   Pflasters)" after the break = high risk (the ring has the same note).
 * Every page: "Wird das Schwangerschaftsrisiko als hoch eingestuft, wird
 *   eine Notfallkontrazeption (NK) empfohlen" and "Im Zweifelsfall und auf
 *   Wunsch der betroffenen Person wird die Abgabe der NK immer empfohlen."
 * The leaflets (checked 2026-11-28) are stricter: NuvaRing (DE/CH) out for
 * up to 3 hours; Evra (EU SmPC) off for under 24 hours.
 */
export const RING_PATCH_SOURCE = 'IENK, August 2026';

/** The one line for every ring / patch result where the leaflet differs from IENK. */
export const LEAFLET_STRICTER_LINE = 'Your product leaflet may be stricter; if in doubt ask a pharmacist.';

/** The citation shown with every ring / patch rule and result. */
export const RING_PATCH_RULE_SOURCE =
  `Swiss pharmacists' guidance (${RING_PATCH_SOURCE}, "Notfallkontrazeption bei hormoneller Verhütung"); for a ring out or a patch off, the same 48-hour limit as UK guidance. ${LEAFLET_STRICTER_LINE}`;

export const RING_OUT_RULE =
  `Ring out: if it was out for less than 48 hours, rinse it in cool or lukewarm water and put it back in. 48 hours or more: put it back in and use condoms for 7 days; in the third week, go straight on to your next ring with no ring-free week; in the first week, if you had sex without a condom in the last 5 days, emergency contraception is recommended. A new ring put in 24 hours or more late after the ring-free week (8 days or more without a ring) is high risk too: use condoms for 7 days, and emergency contraception is recommended after sex without a condom in the last 5 days. ${RING_PATCH_RULE_SOURCE}`;

export const PATCH_OFF_RULE =
  `Patch off, or changed late: less than 48 hours, put on a new patch now. 48 hours or more: put on a new patch and use condoms for 7 days; in the third week, start the next pack straight away with no patch-free week; in the first week, if you had sex without a condom in the last 5 days, emergency contraception is recommended. The first patch after your patch-free week put on 24 hours or more late (8 days or more without a patch) is high risk even under 48 hours: use condoms for 7 days, and emergency contraception is recommended after sex without a condom in the last 5 days. ${RING_PATCH_RULE_SOURCE}`;

export type RingPatchMethod = 'ring' | 'patch';
/**
 * 'out': ring out of the vagina / patch came off or was changed late (hours).
 * 'worn-long': ring only, the same ring left in longer than 3 weeks (days since it went in).
 * 'late-start': the ring- or patch-free week went on too long (hours after the 7 days).
 */
export type RingPatchSituation = 'out' | 'worn-long' | 'late-start';
/** Week of the 3 weeks with a ring in / patches on, or null when she is not sure. */
export type RingPatchWeek = 1 | 2 | 3 | null;

/** IENK limits: ring out / patch off "< 48 Stunden"; break "< 24 Stunden" too long; ring worn "> 3 / 4 / 5 Wochen". */
export const RING_PATCH_OUT_HOURS = 48;
export const RING_PATCH_BREAK_LATE_HOURS = 24;

/** Cycle day (1-28, usual schedule) -> week 1-3 with the ring in / patches on; null in the free week or when unknown. */
export function ringPatchWeek(cycleDay: number | null | undefined): RingPatchWeek {
  if (cycleDay == null || !Number.isFinite(cycleDay) || cycleDay < 1) return null;
  if (cycleDay <= 7) return 1;
  if (cycleDay <= 14) return 2;
  if (cycleDay <= 21) return 3;
  return null;
}

export interface RingPatchGuidance {
  /** 'none' = nothing to do (not late / not too long); 'low' / 'high' = IENK risk; 'check' = week unknown, may be high. */
  risk: 'none' | 'low' | 'high' | 'check';
  title: string;
  steps: string[];
  extraProtection: string | null;
  emergency: { consider: boolean; text: string } | null;
  footer: string;
  /** IENK citation + the leaflet line, on every result. */
  ruleSource: string;
}

// IENK pp. 3-7: "Im Zweifelsfall und auf Wunsch der betroffenen Person wird die Abgabe der NK immer empfohlen."
export const EC_IN_DOUBT = 'If you are unsure, or you would like it, emergency contraception is still recommended: ask a pharmacist.';
const RP_IN_DOUBT = EC_IN_DOUBT;
const RP_EC_RECOMMENDED = 'If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today.';
const RP_CONDOMS_7 = 'Use condoms or avoid sex for the next 7 days.';

/** EC options worded for ring and patch users (same facts as EC_OPTIONS, IENK 8.2026 p. 2). */
export function ringPatchEcOptions(method: RingPatchMethod): string {
  const m = method === 'ring' ? 'ring' : 'patch';
  return `Emergency contraception options: an emergency pill from a pharmacy (no prescription needed in Switzerland; works best the sooner you take it, within 3 to 5 days depending on the type; for someone using a ${m} the pharmacist usually gives the levonorgestrel type, because the hormones in your ${m} can make the other type, ulipristal, work less well, and after ulipristal you pause your ${m} for 5 days; if both the sex and the mistake were more than 72 hours ago, ulipristal is the only emergency pill approved), or a copper IUD fitted by a doctor within 5 days, which is the most effective option.`;
}

/** Patch, under 48 h, first-patch question not answered "no" (IENK p. 7 note). */
export const FIRST_PATCH_WARNING =
  'If this was the first patch after your patch-free week: 24 hours late or more (8 days or more without a patch) is high risk, so use condoms for 7 days.';

export const RING_PATCH_FOOTER = 'If you are unsure, ask your pharmacist or doctor today.';

/**
 * `week` is the week the mistake HAPPENED (ring came out, patch came off or
 * its change fell due), never today's week: a 48 h+ event began 2+ days
 * earlier (independent review 2026-12-21, blocker 1). null = not sure.
 * `firstPatchAfterBreak` (patch, 'out' only): true routes to the late-start
 * branch, because IENK p. 7 counts a first patch "≥ 24 Stunden verspätet"
 * after the patch-free week as high risk (review blocker 2); null = not
 * asked / not sure, which adds that warning to the under-48-hours result.
 */
export function ringPatchGuidance(
  method: RingPatchMethod,
  situation: RingPatchSituation,
  amount: number,
  week: RingPatchWeek = null,
  firstPatchAfterBreak: boolean | null = null,
): RingPatchGuidance {
  if (method === 'patch' && situation === 'out' && firstPatchAfterBreak === true) {
    return ringPatchGuidance('patch', 'late-start', amount);
  }
  const ring = method === 'ring';
  const it = ring ? 'ring' : 'patch';
  const opts = ringPatchEcOptions(method);
  const base = { footer: RING_PATCH_FOOTER, ruleSource: RING_PATCH_RULE_SOURCE };
  // IENK "* … korrekter Anwendung in den letzten 7 Tagen bzw. in den 7 Tagen vor der Pause", worded for the event.
  const correct7 = ring
    ? 'if you used your ring correctly in the 7 days before it came out (or before your ring-free week)'
    : 'if you used your patches correctly in the 7 days before it came off or the change was due (or before your patch-free week)';
  const correctLast7 = 'if you used your ring correctly in the last 7 days';
  const low = (text: string) => ({ consider: false, text: `${text} ${RP_IN_DOUBT} ${opts}` });
  const high = (text: string) => ({ consider: true, text: `${text} ${RP_IN_DOUBT} ${opts}` });
  const valid = Number.isFinite(amount) && amount > 0;

  // 3. Ring- / patch-free week too long (IENK: "≥ 24 Stunden" late = high risk).
  if (situation === 'late-start') {
    if (!valid) return { ...base, risk: 'none', title: 'Not late yet', steps: [ring ? 'Put in a new ring at the end of your 7-day ring-free week.' : 'Put on a new patch at the end of your 7-day patch-free week.'], extraProtection: null, emergency: null };
    const putNew = ring ? 'Put in a new ring now.' : 'Put on a new patch now.';
    if (amount < RING_PATCH_BREAK_LATE_HOURS) {
      return {
        ...base, risk: 'low',
        title: ring ? 'Ring-free week less than a day too long' : 'Patch-free week less than a day too long',
        steps: [putNew, 'Carry on with your usual schedule from this new start.'],
        extraProtection: null,
        emergency: low('Emergency contraception is not needed (less than 24 hours late, under 8 days without a ' + it + ').'),
      };
    }
    return {
      ...base, risk: 'high',
      title: ring ? 'Ring-free week a day or more too long' : 'Patch-free week a day or more too long',
      steps: [putNew, 'Carry on with your usual schedule from this new start.'],
      extraProtection: RP_CONDOMS_7,
      emergency: high(`Your ${it}-free week lasted 8 days or more. ${RP_EC_RECOMMENDED}`),
    };
  }

  // 2. The same ring left in too long (ring only).
  if (situation === 'worn-long') {
    const days = amount;
    if (!ring || !valid || days <= 21) {
      return { ...base, risk: 'none', title: 'Not too long yet', steps: ['Take the ring out at the end of its 3 weeks, as usual.'], extraProtection: null, emergency: null };
    }
    const putNewNoBreak = 'Put in a new ring now and carry on without a ring-free week.';
    if (days <= 28) {
      return {
        ...base, risk: 'low', title: 'Ring in for more than 3, up to 4 weeks',
        steps: ['Either take the ring out and start your ring-free week now, or put in a new ring now and carry on without a ring-free week.'],
        extraProtection: null,
        emergency: low(`Emergency contraception is not needed ${correctLast7}.`),
      };
    }
    if (days <= 35) {
      return {
        ...base, risk: 'low', title: 'Ring in for more than 4, up to 5 weeks',
        steps: [putNewNoBreak],
        extraProtection: RP_CONDOMS_7,
        emergency: low(`Emergency contraception is not needed ${correctLast7}.`),
      };
    }
    return {
      ...base, risk: 'high', title: 'Ring in for more than 5 weeks',
      steps: [putNewNoBreak],
      extraProtection: RP_CONDOMS_7,
      emergency: high(`The same ring was in for more than 5 weeks. ${RP_EC_RECOMMENDED}`),
    };
  }

  // 1. Ring out of the vagina / patch off or changed late.
  const putBack = ring ? 'Rinse the ring in cool or lukewarm water and put it back in now.' : 'Put on a new patch now.';
  if (!valid) {
    return { ...base, risk: 'none', title: 'Nothing to do', steps: [ring ? 'Keep the ring in as usual.' : 'Keep the patch on and change it on your usual day.'], extraProtection: null, emergency: null };
  }
  if (amount < RING_PATCH_OUT_HOURS) {
    if (!ring && firstPatchAfterBreak !== false) {
      // Not known whether this was the first patch after the patch-free
      // week: under 48 h is low risk for a weekly change, but the first
      // patch 24 h or more late is high risk (IENK p. 7 note).
      return {
        ...base, risk: 'check',
        title: 'Patch off or late for less than 48 hours',
        steps: [putBack, FIRST_PATCH_WARNING],
        extraProtection: 'Only if this was the first patch after your patch-free week and it was 24 hours late or more: use condoms or avoid sex for the next 7 days.',
        emergency: {
          consider: true,
          text: `If this was the first patch after your patch-free week, 24 hours late or more, and you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. Otherwise it is not needed ${correct7}. ${RP_IN_DOUBT} ${opts}`,
        },
      };
    }
    return {
      ...base, risk: 'low',
      title: ring ? 'Ring out for less than 48 hours' : 'Patch off or late for less than 48 hours',
      steps: [putBack],
      extraProtection: null,
      emergency: low(`Emergency contraception is not needed ${correct7}.`),
    };
  }
  const title = ring ? 'Ring out for 48 hours or more' : 'Patch off or late for 48 hours or more';
  const week3Step = ring
    ? 'This was in the third week: when this ring is due out, go straight on to your next ring with no ring-free week.'
    : 'This was in the third week: put on a patch from your next pack now and carry on without a patch-free week.';
  const steps = [week === 3 && !ring ? week3Step : putBack];
  if (week === 3 && ring) steps.push(week3Step);
  if (week == null) steps.push(ring
    ? 'If this was in the third week, go straight on to your next ring with no ring-free week.'
    : 'If this was in the third week, use a patch from your next pack and carry on without a patch-free week.');
  const ecText = week === 1
    ? `This was in the first week. ${RP_EC_RECOMMENDED}`
    : week == null
      ? `If this was in the first week and you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. In the second or third week it is not needed ${correct7}.`
      : `In the second or third week, emergency contraception is not needed ${correct7}. If not, ask a pharmacist today.`;
  return {
    ...base,
    risk: week === 1 ? 'high' : week == null ? 'check' : 'low',
    title,
    steps,
    extraProtection: RP_CONDOMS_7,
    emergency: { consider: week === 1 || week == null, text: `${ecText} ${RP_IN_DOUBT} ${opts}` },
  };
}

/** Under the effectiveness ranges (NHS / FSRH figures: typical vs perfect use, first year). */
export const EFFECTIVENESS_NOTE =
  'Effectiveness ranges: the lower number is typical use, when pills are sometimes missed or a ring or patch is late; the higher number is perfect use (NHS, FSRH).';

/** Hours since the pill was due: due day (yyyy-MM-dd) at her usual time (HH:mm). */
export function hoursLateSince(dueDay: string, usualTime: string, now = new Date()): number {
  const [y, m, d] = dueDay.split('-').map(Number);
  const [hh, mm] = /^\d{1,2}:\d{2}$/.test(usualTime) ? usualTime.split(':').map(Number) : [9, 0];
  const due = new Date(y, m - 1, d, hh, mm);
  return Math.max(0, (now.getTime() - due.getTime()) / 3_600_000);
}

/** The quick choices on the guidance sheet: label + a representative hour count. */
export const LATE_CHOICES: { id: string; label: string; hours: number }[] = [
  { id: 'lt3', label: 'Under 3 h', hours: 2 },
  { id: '3-12', label: '3 to under 12 h', hours: 8 },
  { id: '12-24', label: '12–24 h', hours: 18 },
  { id: '24-48', label: '24–48 h', hours: 36 },
  { id: '48plus', label: '48 h to under 8 days', hours: 60 },
  // Combined pill: 8 days late = more than 7 pills missed (IENK p. 3, "> 7 Pillen").
  { id: '8days', label: '8 days or more', hours: 200 },
];

/**
 * The sheet's choices for her pill type. Combined 24/4 (review fix 1,
 * 2026-12-21): more than 7 missed starts at 180 h (7 x 24 + 12), so the last
 * two buttons read "48 h to under 7½ days" / "7½ days or more" (same ids and
 * hours: 60 h and 200 h).
 */
export function lateChoices(pillType?: PillType): { id: string; label: string; hours: number }[] {
  if (pillType !== 'combined-24-4') return LATE_CHOICES;
  return LATE_CHOICES.map(c =>
    c.id === '48plus' ? { ...c, label: '48 h to under 7½ days' }
      : c.id === '8days' ? { ...c, label: '7½ days or more' }
        : c);
}

export function choiceForHours(hours: number, pillType?: PillType): string {
  if (hours < 3) return 'lt3';
  if (hours < 12) return '3-12';
  if (hours < 24) return '12-24';
  if (hours < 48) return '24-48';
  const eightPlus = pillType != null && isCombinedPill(pillType) ? moreThan7Hours(pillType) : COMBINED_MORE_THAN_7_HOURS;
  if (hours < eightPlus) return '48plus';
  return '8days';
}

export interface MissedPillGuidance {
  level: LateLevel;
  /** One calm headline. */
  title: string;
  /** What to do now, in order. */
  steps: string[];
  /** Extra protection needed (condoms / no sex), or null when none. */
  extraProtection: string | null;
  /** Emergency contraception: whether to think about it, and the plain options. */
  emergency: { consider: boolean; text: string } | null;
  /** Always shown last. */
  footer: string;
  /** Where the hour limit for this result comes from, shown on the sheet (combined pill: the Swiss table), or null. */
  ruleSource: string | null;
}

// IENK 8.2026 p. 2: "Die Wirksamkeit von UPA kann durch gleichzeitige oder
// zeitnahe Einnahme von Gestagenen (z. B. orale Kontrazeptiva, Vaginalring,
// transdermales Pflaster) reduziert werden"; LNG "nach Möglichkeit
// bevorzugt"; "Liegen sowohl der Geschlechtsverkehr als auch der
// Anwendungsfehler mehr als 72 Stunden zurück, stellt UPA die einzige
// zugelassene orale Notfallkontrazeption dar"; after UPA "5 Tage pausieren".
export const EC_OPTIONS =
  'Emergency contraception options: an emergency pill from a pharmacy (no prescription needed in Switzerland; works best the sooner you take it, within 3 to 5 days depending on the type; for someone on the pill the pharmacist usually gives the levonorgestrel type, because the hormones in your pill can make the other type, ulipristal, work less well, and after ulipristal you pause your pill for 5 days; if both the sex and the missed pill were more than 72 hours ago, ulipristal is the only emergency pill approved), or a copper IUD fitted by a doctor within 5 days, which is the most effective option.';

export const UNSURE_FOOTER =
  'If you are unsure, ask your pharmacist or doctor today. Your pill leaflet has the rules for your brand.';

const TAKE_NOW = 'Take the late pill now, as soon as you remember.';
const CARRY_ON = 'Take the next pill at your usual time, even if that means two pills today.';

export function missedPillGuidance(pillType: PillType, hoursLate: number, packDay?: number | null): MissedPillGuidance {
  const level = classifyLate(pillType, hoursLate, packDay);
  const showsSwissRule = isCombinedPill(pillType) && (level === 'late' || level === 'missed' || level === 'missed-2plus' || level === 'missed-8plus');
  const is244 = pillType === 'combined-24-4';
  const base = {
    footer: UNSURE_FOOTER,
    ruleSource: level === 'late-restart' && isCombinedPill(pillType)
      ? (is244 ? COMBINED_24_4_BREAK_RULE_LINE : COMBINED_BREAK_RULE_LINE)
      : showsSwissRule ? (is244 ? COMBINED_24_4_RULE_LINE : COMBINED_RULE_LINE) : null,
  };

  if (level === 'break') {
    // The next pack's day 1 is due now or less than a day overdue: say so
    // (a day or more overdue is 'late-restart' / drospirenone 'missed').
    const dueAt = nextPackDueHours(pillType, packDay);
    const nextPackDue = dueAt != null && Number.isFinite(hoursLate) && hoursLate >= dueAt;
    const nextStep = nextPackDue ? NEXT_PACK_DUE_STEP : 'Throw the missed one away and carry on, so your next pack starts on time.';
    // The sheet sends a button's fixed hours: "48 h to under 8 days" = 60 h,
    // while the late-restart point on days 22-27 (72-192 h) lies inside that
    // range, so the result cannot tell; add the conditional high-risk line
    // (IENK p. 3: restart "≥ 24 Stunden verspätet" = high risk; NK
    // "empfohlen"; "Im Zweifelsfall ... immer empfohlen").
    // Combined 24/4: its late-restart point (12 h overdue: day 25 -> 108 h,
    // 26 -> 84, 27 -> 60, 28 -> 36) is below 48 h only on day 28, where the
    // "24-48 h" button (36 h) already gives the late-restart result, and
    // "12-24 h" (at most 24 h) cannot reach 36 h; so 48 h is the right
    // point for its conditional line too (days 25-26 at the 60 h button).
    const mayBeLate = (isCombinedPill(pillType) || pillType === 'pop-drospirenone')
      && Number.isFinite(hoursLate) && hoursLate >= 48;
    // With the conditional line it goes first, and the reassurance "does not
    // change your protection" is not shown next to a flagged EC box.
    const steps = mayBeLate
      ? [is244 ? NEXT_PACK_MAYBE_LATE_LINE_24_4 : NEXT_PACK_MAYBE_LATE_LINE, BREAK_PILL_NO_HORMONES_STEP, nextStep]
      : [
        pillType === 'combined'
          ? 'Pills in the break week (or the coloured pills without hormones) do not protect you, so missing one does not change your protection.'
          : 'The last pills in your pack have no hormones, so missing one does not change your protection.',
        nextStep,
      ];
    return {
      ...base,
      level,
      title: 'This was a break-week pill',
      steps,
      extraProtection: null,
      emergency: mayBeLate ? { consider: true, text: `${EC_IN_DOUBT} ${EC_OPTIONS}` } : null,
    };
  }

  if (level === 'not-late') {
    return {
      ...base,
      level,
      title: 'Not late yet',
      steps: ['Take your pill at your usual time.'],
      extraProtection: null,
      emergency: null,
    };
  }

  if (level === 'late') {
    const window = MISSED_AFTER_HOURS[pillType];
    return {
      ...base,
      level,
      title: 'Late, but you are still protected',
      steps: [
        TAKE_NOW,
        CARRY_ON,
        pillType === 'combined'
          ? 'Less than 24 hours late (less than 48 hours since your last pill) counts as a late pill, not a missed one.'
          : pillType === 'pop-desogestrel' || pillType === 'combined-24-4'
            ? 'Less than 12 hours late (less than 36 hours since your last pill) counts as a late pill, not a missed one.'
            : `Up to ${window} hours late counts as a late pill for this type, not a missed one.`,
      ],
      extraProtection: null,
      emergency: null,
    };
  }

  if (pillType === 'combined-24-4') return combined244Guidance(level, packDay, base);

  if (pillType === 'combined') {
    // IENK flowchart 8.2026, page 3 (see the header), built on CoSRH / FSRH.
    const week1 = packDay != null && packDay >= 1 && packDay <= 7;
    const week3 = packDay != null && packDay >= 15 && packDay <= 21;
    const SKIP_BREAK = 'This was in the last week of hormone pills: finish them, then skip the break and start the next pack straight away.';
    const IN_DOUBT = EC_IN_DOUBT;
    if (level === 'late-restart' && packDay != null) {
      // IENK p. 3: restart "≥ 24 Stunden verspätet" after the break (≥ 9 full
      // days since the last hormone pill) -> high risk; "Neue Packung
      // beginnen + 7 Tage Barrieremethode"; high risk -> "Notfallkontrazeption
      // (NK) empfohlen".
      const days = nextPackDaysLate(hoursLate, packDay);
      const dayWord = days === 1 ? 'day' : 'days';
      return {
        ...base,
        level,
        title: 'Your next pack is late',
        steps: [
          'Start your next pack now: take its first pill today, then one a day at your usual time.',
          'Leave out any break pills you missed.',
        ],
        extraProtection: 'Use condoms or avoid sex for the next 7 days.',
        emergency: {
          consider: true,
          text: `Your next pack is ${days} ${dayWord} late, so your break was longer than 7 days. If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. ${IN_DOUBT} ${EC_OPTIONS}`,
        },
      };
    }
    if (level === 'missed-8plus') {
      // IENK p. 3: "> 7 Pillen -> Hohes Risiko, Neue Packung beginnen + 7 Tage Barrieremethode".
      return {
        ...base,
        level,
        title: 'More than 7 pills missed',
        steps: ['Start a new pack now.'],
        extraProtection: 'Use condoms or avoid sex for the next 7 days.',
        emergency: {
          consider: true,
          text: `More than 7 pills were missed in a row. If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. ${IN_DOUBT} ${EC_OPTIONS}`,
        },
      };
    }
    if (level === 'missed') {
      // One pill: low risk if the pills in the 7 days before (or before the
      // break) were taken correctly. A pack restarted 24 h or more late after
      // the break (pack day 1) counts as high risk.
      const steps = [TAKE_NOW, CARRY_ON, 'Finish the pack as usual.'];
      if (packDay === 1) {
        return {
          ...base,
          level,
          title: 'One pill missed',
          steps,
          extraProtection: 'Use condoms or avoid sex for the next 7 days.',
          emergency: {
            consider: true,
            text: 'This was the first pill of a new pack, so your break was a day or more too long. If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. ' + EC_OPTIONS,
          },
        };
      }
      return {
        ...base,
        level,
        title: 'One pill missed',
        steps,
        extraProtection: packDay == null ? 'If this was the first pill of a new pack (a break of more than 7 days), use condoms or avoid sex for the next 7 days.' : null,
        emergency: {
          consider: false,
          text: (packDay == null
            ? 'If this was the first pill of a new pack and you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. Otherwise, after one missed pill it is not needed if you took your pills correctly in the last 7 days (or the 7 days before your break). '
            : 'Emergency contraception is not needed after one missed pill if you took your pills correctly in the last 7 days (or the 7 days before your break). Ask a pharmacist today if you also missed pills earlier in this pack or at the end of the last pack. ') + IN_DOUBT + ' ' + EC_OPTIONS,
        },
      };
    }
    // Two to seven missed (48 h late or more).
    const steps = [
      'Take the most recent missed pill now. Leave any earlier missed pills in the pack.',
      CARRY_ON,
    ];
    if (week3) steps.push(SKIP_BREAK);
    steps.push('If you missed more than 7 pills in a row, start a new pack instead and use condoms for 7 days; if you had sex without a condom in the last 5 days, emergency contraception is recommended.');
    const ecText = week1
      ? 'The missed pills were in the first week of the pack. If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today.'
      : packDay == null
        ? 'If the missed pills were in the first week of the pack and you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. In the second or third week, with no more than 7 pills missed, it is not needed if you took your pills correctly in the 7 days before the missed ones (or the 7 days before your break).'
        : 'In the second or third week of the pack, with no more than 7 pills missed, emergency contraception is not needed if you took your pills correctly in the 7 days before the missed ones (or the 7 days before your break). If not, ask a pharmacist today.';
    return {
      ...base,
      level,
      title: 'Two or more pills missed',
      steps,
      extraProtection: 'Use condoms or avoid sex until you have taken 7 hormone pills in a row.',
      emergency: {
        consider: packDay == null || week1,
        text: `${ecText} ${IN_DOUBT} ${EC_OPTIONS}`,
      },
    };
  }

  if (pillType === 'pop-drospirenone') {
    let steps = [TAKE_NOW, CARRY_ON];
    let title = 'Pill missed (more than 24 hours late)';
    let consider = false;
    let ecLine = 'If you had sex without a condom since the pill was due, or before you have taken 7 pills in a row again, ask a pharmacist about emergency contraception today.';
    if (packDay != null && packDay > ACTIVE_DAYS['pop-drospirenone']) {
      // Hormone-free day so late that the next pack is a day or more late
      // (app decision, see lateRestartHours): treated as a missed first-week pill.
      steps = ['Your next pack should have started: take its first pill now, then one a day at your usual time.', 'Leave out any pills without hormones you missed.'];
      title = 'Your next pack is late';
      consider = true;
      ecLine = 'Your next pack started late, which counts like a missed pill in its first week. If you had sex without a condom in the 4 hormone-free days or since the pill was due, emergency contraception is recommended: talk to a pharmacist today.';
    } else if (packDay != null && packDay >= 1 && packDay <= 7) {
      consider = true;
      ecLine = 'The missed pill was in the first week of the pack. If you had sex without a condom in the 4 hormone-free days before this pack or since the pill was due, emergency contraception is recommended: talk to a pharmacist today.';
    } else if (packDay != null && packDay >= 15 && packDay <= 24) {
      steps.push('Skip the 4 pills without hormones and start the next pack straight after the last hormone pill.');
    }
    return {
      ...base,
      level,
      title,
      steps,
      extraProtection: 'Use condoms or avoid sex for the next 7 days.',
      emergency: { consider, text: `${ecLine} ${EC_OPTIONS}` },
    };
  }

  // Traditional and desogestrel progestogen-only pills.
  const limit = MISSED_AFTER_HOURS[pillType];
  return {
    ...base,
    level,
    title: pillType === 'pop-desogestrel' ? `Pill missed (${limit} hours late or more)` : `Pill missed (more than ${limit} hours late)`,
    steps: [
      'Take one pill now, as soon as you remember. If you missed more than one, still take only one.',
      CARRY_ON,
    ],
    extraProtection: pillType === 'pop-desogestrel'
      ? 'Use condoms or avoid sex for the next 7 days (Swiss guidance and leaflet; UK guidance says 2 days).'
      : 'Use condoms or avoid sex for the next 2 days (48 hours).',
    emergency: {
      consider: true,
      // Desogestrel: IENK 8.2026 p. 4, 36 h or more since the last pill with sex in the last 5 days = high risk, EC recommended.
      text: pillType === 'pop-desogestrel'
        ? `If you had sex without a condom in the last 5 days, emergency contraception is recommended: talk to a pharmacist today. ${EC_OPTIONS}`
        : `If you had sex without a condom since the pill was due, or before protection is back, emergency contraception may be needed: talk to a pharmacist today. ${EC_OPTIONS}`,
    },
  };
}

/**
 * Combined 24/4 (24 hormone pills + 4 without), missed / late-restart
 * results. Structure of the IENK 8.2026 p. 3 chart, rules of the Swiss
 * Fachinformation for 24+4 pills (see the header for the quotes and the
 * app decisions). Weeks: 1 = days 1-7, 2 = days 8-14, 3 = days 15-24.
 */
function combined244Guidance(
  level: LateLevel,
  packDay: number | null | undefined,
  base: { footer: string; ruleSource: string | null },
): MissedPillGuidance {
  const week1 = packDay != null && packDay >= 1 && packDay <= 7;
  const week3 = packDay != null && packDay >= 15 && packDay <= 24;
  const unknown = packDay == null;
  const CONDOMS_7 = 'Use condoms or avoid sex for the next 7 days.';
  // Fachinformation 15.-24. Einnahmetag: "Die 4 Placebo-Filmtabletten ...
  // werden nicht eingenommen. Mit der Einnahme aus der nächsten Packung ist
  // unmittelbar nach Einnahme der letzten wirkstoffhaltigen Filmtablette zu
  // beginnen" (FSRH CEU: "omit the HFI").
  const SKIP_BREAK = 'This was in days 15 to 24 of the pack: finish the hormone pills, leave out the 4 pills without hormones and start the next pack straight away.';
  const SKIP_BREAK_IF = 'If this was in days 15 to 24 of the pack: finish the hormone pills, leave out the 4 pills without hormones and start the next pack straight away.';
  // Fachinformation 1.-7. Einnahmetag: pregnancy possible after sex "in den
  // vorangegangenen 7 Tagen"; IENK: high risk -> "NK empfohlen".
  // Review fix 2 (2026-12-21): EC works within 5 days; the leaflets' "in der
  // Woche, bevor" -> 6-7 days ago is a pharmacist question (pregnancy possible).
  const EC_WEEK1 = EC_WEEK1_24_4;

  if (level === 'late-restart' && packDay != null) {
    return {
      ...base,
      level,
      title: 'Your next pack is late',
      steps: [
        'Start your next pack now: take its first pill today, then one a day at your usual time.',
        'Leave out any pills without hormones you missed.',
      ],
      extraProtection: CONDOMS_7,
      emergency: {
        consider: true,
        text: `Your next pack started 12 hours or more late, so your break was longer than 4 days; that counts like a missed pill in the first week. ${EC_WEEK1} ${EC_IN_DOUBT} ${EC_OPTIONS}`,
      },
    };
  }

  if (level === 'missed-8plus') {
    // IENK p. 3: "> 7 Pillen -> Hohes Risiko, Neue Packung beginnen + 7 Tage Barrieremethode".
    return {
      ...base,
      level,
      title: 'More than 7 pills missed',
      steps: ['Start a new pack now.'],
      extraProtection: CONDOMS_7,
      emergency: {
        consider: true,
        text: `More than 7 pills were missed in a row. ${EC_WEEK1} ${EC_IN_DOUBT} ${EC_OPTIONS}`,
      },
    };
  }

  const twoPlus = level === 'missed-2plus';
  const steps = twoPlus
    ? ['Take the most recent missed pill now. Leave any earlier missed pills in the pack.', CARRY_ON]
    : [TAKE_NOW, CARRY_ON];
  if (week3) steps.push(SKIP_BREAK);
  if (unknown) steps.push(SKIP_BREAK_IF);
  if (twoPlus) steps.push(`If you missed more than 7 pills in a row, start a new pack instead and use condoms for 7 days. ${EC_WEEK1}`);

  if (week1) {
    // Fachinformation 1.-7. Einnahmetag: 7 days of condoms after any missed
    // pill; IENK week 1 = high risk -> EC recommended. No reassurance here.
    return {
      ...base,
      level,
      title: twoPlus ? 'Two or more pills missed' : 'One pill missed',
      steps,
      extraProtection: CONDOMS_7,
      emergency: {
        consider: true,
        text: `The missed pill was in the first 7 days of the pack. ${EC_WEEK1} ${EC_IN_DOUBT} ${EC_OPTIONS}`,
      },
    };
  }

  if (unknown) {
    // Pack day not known: could be days 1-7, so flagged; no "not needed" line beside the flag.
    return {
      ...base,
      level,
      title: twoPlus ? 'Two or more pills missed' : 'One pill missed',
      steps,
      extraProtection: twoPlus
        ? 'Use condoms or avoid sex until you have taken 7 hormone pills in a row.'
        : 'If this was in the first 7 days of the pack, or you missed other pills in the 7 days before it, use condoms or avoid sex for the next 7 days.',
      emergency: {
        consider: true,
        text: `Missed pill in the first 7 days of the pack: ${EC_WEEK1} Later in the pack, ask a pharmacist today if you also missed pills in the 7 days before it. ${EC_IN_DOUBT} ${EC_OPTIONS}`,
      },
    };
  }

  // Days 8-24: low risk if the 7 days before were regular (leaflet; IENK week 2/3 "Niedriges Risiko*").
  return {
    ...base,
    level,
    title: twoPlus ? 'Two or more pills missed' : 'One pill missed',
    steps,
    extraProtection: twoPlus
      ? 'Use condoms or avoid sex until you have taken 7 hormone pills in a row.'
      : 'If you did not take all your pills correctly in the 7 days before this one, use condoms or avoid sex for the next 7 days.',
    emergency: {
      consider: false,
      text: `Emergency contraception is not needed if you took your pills correctly in the 7 days before the missed ${twoPlus ? 'ones' : 'one'}${twoPlus ? ', with no more than 7 missed' : ''}. If not, ask a pharmacist today. ${EC_IN_DOUBT} ${EC_OPTIONS}`,
    },
  };
}
