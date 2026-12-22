// Trying to conceive: the "Fertility outlook" card's three chips and its
// bottom line (FertilityOutlookCard). Pure, so the rules are unit-tested.
//
// QA 2026-12-22, sources fetched that day:
// - AMH. ASRM Practice Committee, "Testing and interpreting measures of
//   ovarian reserve" (Fertil Steril 2020;114:1151-7): "Markers of ovarian
//   reserve do not predict current reproductive potential among women with
//   unproven fertility"; "they should not be used as a fertility test".
//   The card coloured AMH red / amber, let a low AMH alone produce "At
//   least one signal flags a meaningful concern", asked her to "Upload a
//   recent AMH lab to anchor your reserve estimate" and told everyone to
//   "retest AMH yearly". Now the AMH chip is shown for information only
//   (neutral colour, with the ASRM point), it never drives the bottom
//   line, and no test is suggested.
// - Age. ASRM "Fertility evaluation of infertile women" (Fertil Steril
//   2026;126:1027-36): evaluation "at 6 months when the female partner is
//   >=35"; "In women >40 years of age, more immediate evaluation ... may be
//   warranted". The card showed 40 as amber with no advice while the
//   "Trying since" card (lib/ttc.ts) already says "From 40 ... a check-up
//   early on": 40 is now red with the same advice, and 35-39 name the
//   6-month rule. Fecundity falling from about 32 and faster after 37:
//   ACOG/ASRM Committee Opinion 589 (2014), as before.
// - Cycle length. Same ASRM 2026 document: testing "without delay" with
//   "cycle length <25 or >35 days". The chip judged only the spread (SD)
//   of every cycle ever logged; it now uses her last 6 cycles and flags an
//   average outside 25-35 days.

import { amhNoteFor, type AmhAssessment } from './hormone-reference';

export type SignalColor = 'green' | 'amber' | 'red' | 'muted';

export interface OutlookSignal {
  label: string;
  value: string;
  color: SignalColor;
  detail?: string;
  /** Data behind the chip (a chip with no data does not keep the card open). */
  hasData: boolean;
  /** Counts toward the bottom line. AMH never does (ASRM 2020). */
  counts: boolean;
}

export const AMH_NOT_A_FERTILITY_TEST =
  'AMH shows roughly how many eggs are left and helps plan IVF, but it does not reliably predict your chance of getting pregnant naturally (ASRM).';

export function ageSignal(age: number | null): OutlookSignal {
  if (age == null) {
    return { label: 'Age', value: 'unknown', color: 'muted', detail: 'Add your date of birth in Me → Profile.', hasData: false, counts: false };
  }
  const six = 'From 35, doctors suggest a check-up after 6 months of trying.';
  let color: SignalColor;
  let detail: string;
  if (age < 30) { color = 'green'; detail = 'Fertility is at its highest in these years.'; }
  else if (age < 35) { color = 'green'; detail = 'Fertility starts to fall gradually from about 32.'; }
  else if (age < 38) { color = 'amber'; detail = `Mid-30s: fertility keeps falling gradually. ${six}`; }
  else if (age < 40) { color = 'amber'; detail = `The fall is faster after 37. ${six}`; }
  else if (age < 43) { color = 'red'; detail = 'From 40, doctors suggest a fertility check-up early on, without waiting.'; }
  else { color = 'red'; detail = 'Natural conception is possible but becomes uncommon; see a fertility specialist early on to talk through your options.'; }
  return { label: 'Age', value: `${age}`, color, detail, hasData: true, counts: true };
}

export function amhSignal(a: { reserveLabel: AmhAssessment['reserveLabel']; note: string } | null): OutlookSignal {
  if (!a) {
    return {
      label: 'AMH (reserve)', value: 'no data', color: 'muted',
      detail: `Not needed to try for a baby. ${AMH_NOT_A_FERTILITY_TEST}`,
      hasData: false, counts: false,
    };
  }
  return {
    label: 'AMH (reserve)', value: a.reserveLabel.replace(/_/g, ' '), color: 'muted',
    detail: `${amhNoteFor(a, 'conception')} ${AMH_NOT_A_FERTILITY_TEST}`,
    hasData: true, counts: false,
  };
}

/** How many recent cycles the regularity chip reads. */
export const OUTLOOK_CYCLES = 6;

export function cycleSignal(periodStarts: string[]): OutlookSignal {
  const label = 'Cycle regularity';
  const days = [...new Set(periodStarts.map(s => s.slice(0, 10)).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)))].sort();
  if (days.length < 3) {
    return { label, value: 'need more data', color: 'muted', detail: `Log at least 3 periods for a regularity estimate (you have ${days.length}).`, hasData: false, counts: false };
  }
  const recent = days.slice(-(OUTLOOK_CYCLES + 1));
  const utc = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const gaps: number[] = [];
  let longest = 0;
  for (let i = 1; i < recent.length; i++) {
    const g = Math.round((utc(recent[i]) - utc(recent[i - 1])) / 86_400_000);
    if (g >= 18 && g <= 60) gaps.push(g);
    else if (g > 60) longest = Math.max(longest, g);
  }
  if (gaps.length < 2 && longest > 0) {
    return { label, value: 'gap', color: 'amber', detail: `One gap between periods was ${longest} days: if your period really stopped that long, see a doctor.`, hasData: true, counts: true };
  }
  if (gaps.length < 2) {
    return { label, value: 'unclear', color: 'muted', detail: 'Logged cycles look unusual: review the cycle history.', hasData: false, counts: false };
  }
  // A gap over 60 days is left out of the average (often a missed log),
  // but it must not end in "Very regular": it may be a real missed period
  // (ASRM 2026 "amenorrhea"; medical review D). A red result stays red.
  const gapNote = longest > 0 ? `One gap between periods was ${longest} days: if your period really stopped that long, see a doctor.` : null;
  const withGap = (sig: OutlookSignal): OutlookSignal => (!gapNote ? sig
    : sig.color === 'red' ? { ...sig, detail: `${sig.detail} ${gapNote}` }
    : { ...sig, color: 'amber', detail: gapNote });
  const mean = gaps.reduce((s, v) => s + v, 0) / gaps.length;
  const sd = Math.sqrt(gaps.map(v => (v - mean) ** 2).reduce((s, v) => s + v, 0) / gaps.length);
  const avg = Math.round(mean);
  if (avg < 25 || avg > 35) {
    return withGap({
      label, value: `${avg} days`, color: 'red',
      detail: `Your recent cycles average ${avg} days. With cycles shorter than 25 or longer than 35 days, doctors suggest a check-up without waiting.`,
      hasData: true, counts: true,
    });
  }
  let color: SignalColor;
  let detail: string;
  if (sd < 3) { color = 'green'; detail = `Very regular (±${sd.toFixed(1)}d); your fertile window is easier to estimate.`; }
  else if (sd < 7) { color = 'amber'; detail = `Some variability (±${sd.toFixed(1)}d); your fertile window may shift from cycle to cycle.`; }
  else { color = 'red'; detail = `High variability (±${sd.toFixed(1)}d); worth discussing with your doctor while trying to conceive.`; }
  return withGap({ label, value: `±${sd.toFixed(0)}d`, color, detail, hasData: true, counts: true });
}

export function outlookSignals(age: number | null, amh: { reserveLabel: AmhAssessment['reserveLabel']; note: string } | null, periodStarts: string[]): OutlookSignal[] {
  return [ageSignal(age), amhSignal(amh), cycleSignal(periodStarts)];
}

/** The bottom line from the age and cycle chips only; null when neither has data. */
export function outlookBottomLine(signals: OutlookSignal[]): string | null {
  const c = signals.filter(s => s.counts);
  if (c.some(s => s.color === 'red')) return 'At least one signal is a reason for a fertility check-up: talk to your gynaecologist about next steps.';
  if (c.some(s => s.color === 'amber')) return 'Mostly favourable, with one signal to keep an eye on. Logging the next few cycles will sharpen the picture.';
  if (c.some(s => s.color === 'green')) return 'Your age and cycles look favourable. Keep logging your cycles.';
  return null;
}
