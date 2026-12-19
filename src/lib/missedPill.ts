// What to do after a late or missed pill, by pill type and hours late.
//
// Sources (the hour limits and steps below follow these, the stricter one
// where they differ; the leaflet in her own pack wins if it says something
// different). FSRH is listed first for history; the combined-pill hours
// now follow the Swiss rule further down:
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
//     after week-1 misses). WHO Selected Practice Recommendations (3rd ed.
//     2016) use the same thresholds. Checked against all of the above on
//     2026-11-27.
//   - Swiss practice is STRICTER for the combined pill (corrected
//     2026-12-02; the earlier note here said the hour limits were the
//     same): IENK / pharmaSuisse "Differenziertes Vorgehen bei fehlerhafter
//     Anwendung einer hormonellen Verhütung" (Jan 2021, updated Oct 2021,
//     sexuelle-gesundheit.ch), which Swiss pharmacists use, and Swiss /
//     German combined-pill leaflets: up to 12 h late does not reduce
//     protection; more than 12 h late = missed. One pill missed in week 1
//     -> EC if sex in the last 5 days + 7 days of condoms; one missed in
//     week 2 (pills before taken correctly) -> nothing more; one missed in
//     week 3 -> no EC, run straight into the next pack (or a break of up
//     to 7 days counting the missed day); 2 or more missed in the last 7
//     days, in ANY week -> EC + 7 days of condoms (week 3: no break).
//     Desogestrel: 12 h as FSRH, but 7 days of condoms (IENK and the Swiss
//     leaflet; FSRH 48 h). The app follows the stricter rule each time.
//     IENK recommendations May 2026: levonorgestrel is the first-choice
//     emergency pill for someone on hormonal contraception; after
//     ulipristal the pill must be paused for 5 days (with condoms).
//     The May 2026 companion table could not be found online; the 2021
//     table is the latest full version checked.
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

/** Hours late after which the pill counts as missed (combined: Swiss IENK / leaflets 12 h; FSRH allows 24 h). */
export const MISSED_AFTER_HOURS: Record<PillType, number> = {
  combined: 12,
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
  | 'missed-2plus'   // combined only: 36 h or more = the next pill is also more than 12 h late
  | 'break';         // the missed pill was a break / hormone-free pill

export function classifyLate(pillType: PillType, hoursLate: number, packDay?: number | null): LateLevel {
  if (packDay != null && packDay > ACTIVE_DAYS[pillType]) return 'break';
  if (!Number.isFinite(hoursLate) || hoursLate <= 0) return 'not-late';
  const limit = MISSED_AFTER_HOURS[pillType];
  // "more than 3 / 12 / 24 hours late" (FSRH POP; IENK: "mit >12 Std. Verspätung").
  const missed = hoursLate > limit;
  if (!missed) return 'late';
  if (pillType === 'combined' && hoursLate > 24 + limit) return 'missed-2plus';
  return 'missed';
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
 * The visible label for the Swiss 12-hour rule for the combined pill
 * (founder decision 2026-12-11: keep the rule, name its source). The IENK
 * May 2026 companion table could not be found online, so this stays the
 * latest table checked.
 */
export const SWISS_COMBINED_SOURCE = 'pharmaSuisse/IENK table, 2021';

/** Shown on every combined-pill late / missed result: the 12-hour rule and its source. */
export const COMBINED_RULE_LINE =
  `Combined pill: up to 12 hours late is a late pill, more than 12 hours is a missed one (Swiss rule, ${SWISS_COMBINED_SOURCE}; UK guidance allows 24 hours).`;

/** The sources line under the guidance (plain names, no links needed on paper). */
export const SOURCES_LINE =
  `Based on: the Swiss pharmacists' guidance (${SWISS_COMBINED_SOURCE}) and Swiss pill leaflets, FSRH (UK) missed-pill guidance for progestogen-only pills, and the CDC U.S. Selected Practice Recommendations for Contraceptive Use (2024). Where they differ, the app uses the stricter rule (for the combined pill, 12 hours instead of the UK's 24).`;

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
  { id: '3-12', label: '3–12 h', hours: 8 },
  { id: '12-24', label: '12–24 h', hours: 18 },
  { id: '24-36', label: '24–36 h', hours: 30 },
  { id: '36plus', label: 'More than 36 h', hours: 48 },
];

export function choiceForHours(hours: number): string {
  if (hours < 3) return 'lt3';
  if (hours <= 12) return '3-12';
  if (hours < 24) return '12-24';
  if (hours <= 36) return '24-36';
  return '36plus';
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
        `Up to ${window} hours late counts as a late pill for this type, not a missed one.`,
      ],
      extraProtection: null,
      emergency: null,
    };
  }

  if (pillType === 'combined') {
    // Swiss IENK / pharmaSuisse 2021 table (see the header): stricter than FSRH.
    const week1 = packDay != null && packDay >= 1 && packDay <= 7;
    const week3 = packDay != null && packDay >= 15 && packDay <= 21;
    const SKIP_BREAK = 'This was in the last week of hormone pills: finish them, then skip the break and start the next pack straight away.';
    if (level === 'missed') {
      const steps = [TAKE_NOW, CARRY_ON];
      if (week3) steps.push(SKIP_BREAK);
      else if (!week1) steps.push('Finish the pack as usual and take your normal break.');
      if (week1) {
        return {
          ...base,
          level,
          title: 'One pill missed',
          steps,
          extraProtection: 'Use condoms or avoid sex for the next 7 days.',
          emergency: {
            consider: true,
            text: 'The missed pill was in the first week of the pack. If you had sex without a condom in the last 5 days, emergency contraception is needed: talk to a pharmacist today. ' + EC_OPTIONS,
          },
        };
      }
      return {
        ...base,
        level,
        title: 'One pill missed',
        steps,
        extraProtection: packDay == null ? 'If the missed pill was in the first week of the pack, use condoms or avoid sex for the next 7 days.' : null,
        emergency: {
          consider: false,
          text: (packDay == null
            ? 'If the missed pill was in the first week of the pack and you had sex without a condom in the last 5 days, emergency contraception is needed: talk to a pharmacist today. Later in the pack, if the pills before were taken correctly, it is not needed. '
            : 'Emergency contraception is not needed after one missed pill here if the pills in the 7 days before were taken correctly. Ask a pharmacist if you also missed pills earlier in this pack or at the end of the last pack. ') + EC_OPTIONS,
        },
      };
    }
    // Two or more missed (the next pill is also more than 12 h late).
    const steps = [
      'Take the most recent missed pill now. Leave any earlier missed pills in the pack.',
      CARRY_ON,
    ];
    if (week3) steps.push(SKIP_BREAK);
    return {
      ...base,
      level,
      title: 'Two or more pills missed',
      steps,
      extraProtection: 'Use condoms or avoid sex until you have taken 7 hormone pills in a row.',
      emergency: {
        consider: true,
        text: `With two or more pills missed, emergency contraception is needed if you had sex without a condom in the last 5 days (Swiss pharmacists' guidance; UK guidance is less strict in the second week): talk to a pharmacist today. ${EC_OPTIONS}`,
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
    title: `Pill missed (more than ${limit} hours late)`,
    steps: [
      'Take one pill now, as soon as you remember. If you missed more than one, still take only one.',
      CARRY_ON,
    ],
    extraProtection: pillType === 'pop-desogestrel'
      ? 'Use condoms or avoid sex for the next 7 days (Swiss guidance and leaflet; UK guidance says 2 days).'
      : 'Use condoms or avoid sex for the next 2 days (48 hours).',
    emergency: {
      consider: true,
      text: `If you had sex without a condom since the pill was due, or before protection is back, emergency contraception may be needed: talk to a pharmacist today. ${EC_OPTIONS}`,
    },
  };
}
