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
// Plain language, no brand names. Never a diagnosis: every result ends
// with "if unsure, ask your pharmacist or doctor".

export type PillType = 'combined' | 'pop-traditional' | 'pop-desogestrel' | 'pop-drospirenone';

export const PILL_TYPES: { id: PillType; label: string; hint: string }[] = [
  { id: 'combined', label: 'Combined pill', hint: 'Oestrogen + progestogen, usually 21 pills then a break' },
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
  'pop-traditional': 3,
  'pop-desogestrel': 12,
  'pop-drospirenone': 24,
};

/** Pack days that hold hormone pills (the rest are a break / hormone-free pills). */
export const ACTIVE_DAYS: Record<PillType, number> = {
  combined: 21,
  'pop-traditional': 28,
  'pop-desogestrel': 28,
  'pop-drospirenone': 24,
};

export type LateLevel =
  | 'not-late'       // not due yet / on time
  | 'late'           // late but still protected
  | 'missed'         // past the window (combined: one pill)
  | 'missed-2plus'   // combined only: 48 h or more late = two or more pills missed (IENK 8.2026)
  | 'break';         // the missed pill was a break / hormone-free pill

export function classifyLate(pillType: PillType, hoursLate: number, packDay?: number | null): LateLevel {
  if (packDay != null && packDay > ACTIVE_DAYS[pillType]) return 'break';
  if (!Number.isFinite(hoursLate) || hoursLate <= 0) return 'not-late';
  const limit = MISSED_AFTER_HOURS[pillType];
  // Combined (IENK 8.2026): "< 48 Stunden" since the last pill = late, so
  // 24 h late or more = one missed; 48 h late or more = two or more missed.
  if (pillType === 'combined') {
    if (hoursLate < limit) return 'late';
    return hoursLate >= 2 * limit ? 'missed-2plus' : 'missed';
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
  'pop-traditional': 2,
  'pop-desogestrel': 4,
  'pop-drospirenone': 4,
};

/** The vomiting window as the guideline words it ("2 hours", "3–4 hours"). */
export const VOMIT_WINDOW_TEXT: Record<PillType, string> = {
  combined: '3 hours',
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
  const replaceBy = MISSED_AFTER_HOURS[pillType];
  return `If you vomit within ${VOMIT_WINDOW_TEXT[pillType]} of a pill, or have severe watery diarrhoea soon after one, take another pill of the same type as soon as possible. If that extra pill is taken more than ${replaceBy} hours after your usual time, follow the missed-pill steps.`;
}

/**
 * The visible label for the Swiss rule for the combined pill (guideline
 * audit 2026-12-19, changed 2026-12-21: the 2021 table's 12-hour rule was
 * replaced by the IENK flowchart of August 2026, see the header).
 */
export const SWISS_COMBINED_SOURCE = 'IENK, August 2026';

/** Shown on every combined-pill late / missed result: the hour rule and its source. */
export const COMBINED_RULE_LINE =
  `Combined pill: less than 24 hours late (less than 48 hours since your last pill) is a late pill; 24 hours late or more is a missed one (Swiss pharmacists' guidance, ${SWISS_COMBINED_SOURCE}, the same as UK guidance). Some pill leaflets give a shorter time: if yours does, ask your pharmacist.`;

/** The sources line under the guidance (plain names, no links needed on paper). */
export const SOURCES_LINE =
  `Based on: the Swiss pharmacists' guidance (${SWISS_COMBINED_SOURCE}, "Notfallkontrazeption bei hormoneller Verhütung") and Swiss pill leaflets, FSRH (UK) missed-pill guidance for progestogen-only pills, and the CDC U.S. Selected Practice Recommendations for Contraceptive Use (2024). Where the Swiss and UK guidance differ, the app uses the stricter one (for the desogestrel mini-pill, 7 days of condoms instead of 2). Your own pill leaflet may give a shorter time.`;

/**
 * Ring out / patch off (checked 2026-11-28). The package leaflets are
 * stricter than UK guidance, and the leaflet wins: NuvaRing leaflet (DE/CH
 * text) = out for up to 3 hours, rinse and put back; longer = 7 days of
 * condoms, and in week 3 a new ring straight away (or a break per the
 * leaflet). Evra patch leaflet (EU SmPC) = off for under 24 hours, stick it
 * back or apply a new one; 24 hours or more = start a new patch cycle and
 * use condoms for 7 days. FSRH CEU "Recommended actions after incorrect use
 * of combined hormonal contraception" (2020, amended 2021) allows up to
 * 48 hours for both.
 */
export const RING_OUT_RULE =
  'Ring out: if it was out for less than 3 hours, rinse it in cool or lukewarm water and put it back. If it was out longer, or you are not sure, put it back (or a new one), use condoms for 7 days, follow your ring leaflet and ask a pharmacist today whether you need emergency contraception.';

export const PATCH_OFF_RULE =
  'Patch off: if it came off less than 24 hours ago, stick it back on, or put on a new one if it no longer sticks. If it was off for 24 hours or more, or you are not sure, put on a new patch to start a new cycle, use condoms for 7 days and ask a pharmacist today whether you need emergency contraception.';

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
  { id: '48plus', label: '48 h or more', hours: 60 },
];

export function choiceForHours(hours: number): string {
  if (hours < 3) return 'lt3';
  if (hours < 12) return '3-12';
  if (hours < 24) return '12-24';
  if (hours < 48) return '24-48';
  return '48plus';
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

export const EC_OPTIONS =
  'Emergency contraception options: an emergency pill from a pharmacy (no prescription needed in Switzerland; works best the sooner you take it, within 3 to 5 days depending on the type; for someone on the pill the pharmacist usually gives the levonorgestrel type, because after the other type you pause your pill for 5 days), or a copper IUD fitted by a doctor within 5 days, which is the most effective option.';

export const UNSURE_FOOTER =
  'If you are unsure, ask your pharmacist or doctor today. Your pill leaflet has the rules for your brand.';

const TAKE_NOW = 'Take the late pill now, as soon as you remember.';
const CARRY_ON = 'Take the next pill at your usual time, even if that means two pills today.';

export function missedPillGuidance(pillType: PillType, hoursLate: number, packDay?: number | null): MissedPillGuidance {
  const level = classifyLate(pillType, hoursLate, packDay);
  const showsSwissRule = pillType === 'combined' && (level === 'late' || level === 'missed' || level === 'missed-2plus');
  const base = { footer: UNSURE_FOOTER, ruleSource: showsSwissRule ? COMBINED_RULE_LINE : null };

  if (level === 'break') {
    return {
      ...base,
      level,
      title: 'This was a break-week pill',
      steps: [
        pillType === 'combined'
          ? 'Pills in the break week (or the coloured pills without hormones) do not protect you, so missing one does not change your protection.'
          : 'The last pills in your pack have no hormones, so missing one does not change your protection.',
        'Throw the missed one away and carry on, so your next pack starts on time.',
      ],
      extraProtection: null,
      emergency: null,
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
          : pillType === 'pop-desogestrel'
            ? 'Less than 12 hours late (less than 36 hours since your last pill) counts as a late pill, not a missed one.'
            : `Up to ${window} hours late counts as a late pill for this type, not a missed one.`,
      ],
      extraProtection: null,
      emergency: null,
    };
  }

  if (pillType === 'combined') {
    // IENK flowchart 8.2026, page 3 (see the header), built on CoSRH / FSRH.
    const week1 = packDay != null && packDay >= 1 && packDay <= 7;
    const week3 = packDay != null && packDay >= 15 && packDay <= 21;
    const SKIP_BREAK = 'This was in the last week of hormone pills: finish them, then skip the break and start the next pack straight away.';
    const IN_DOUBT = 'If you are unsure, or you would like it anyway, a pharmacist can still give you emergency contraception.';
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
    const steps = [TAKE_NOW, CARRY_ON];
    let consider = false;
    let ecLine = 'If you had sex without a condom since the pill was due, or before you have taken 7 pills in a row again, ask a pharmacist about emergency contraception today.';
    if (packDay != null && packDay >= 1 && packDay <= 7) {
      consider = true;
      ecLine = 'The missed pill was in the first week of the pack. If you had sex without a condom in the 4 hormone-free days before this pack or since the pill was due, emergency contraception may be needed: talk to a pharmacist today.';
    } else if (packDay != null && packDay >= 15 && packDay <= 24) {
      steps.push('Skip the 4 pills without hormones and start the next pack straight after the last hormone pill.');
    }
    return {
      ...base,
      level,
      title: 'Pill missed (more than 24 hours late)',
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
