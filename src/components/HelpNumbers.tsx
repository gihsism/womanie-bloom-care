// Tappable Swiss help numbers, shared by the postpartum mood texts, the
// EPDS screener and the recovery check-in (QA 2026-12-21 review).
//   143  Die Dargebotene Hand, day and night (143.ch)
//   0800 143 000  its English line, "Support in English: Call 0800 143 000
//        from 6-11 pm" (143.ch, checked 2026-12-21)
//   144  ambulance / medical emergency

import { EMERGENCY_PAGE_NUMBERS, SELF_HARM_143_PREFIX, SELF_HARM_144, selfHarmDoctorToday, type HelpNumber } from '@/lib/helpNumbers';

// Accessibility pass 2026-12-22: each number is a real link (tel:) whose
// accessible name says what it calls ("144, Ambulance"; the visible
// digits stay in the name, WCAG 2.5.3), and `tap-target` (index.css) gives
// it an invisible 44 x 44 px touch area without moving the sentence.
const LINK = 'tap-target underline underline-offset-2 font-medium whitespace-nowrap';

/** "144, Ambulance": the names of the emergency page (help-lines.ts). No
 *  "Call" in front: the sentences around the links already say "call". */
export const callLabel = (n: Pick<HelpNumber, 'number' | 'name'>): string => n.name ? `${n.number}, ${n.name}` : n.number;
const byTel = (tel: string): HelpNumber => EMERGENCY_PAGE_NUMBERS.find(n => n.tel === tel) ?? { number: tel, tel, name: '', when: '' };

const Tel = ({ href }: { href: `tel:${string}` }) => {
  const n = byTel(href.slice(4));
  return <a href={href} aria-label={callLabel(n)} className={LINK}>{n.number}</a>;
};

export const Tel143 = () => <Tel href="tel:143" />;
export const Tel144 = () => <Tel href="tel:144" />;
export const Tel143English = () => <Tel href="tel:+41800143000" />;

/** "143, day and night (in English: 0800 143 000, 6–11 pm)" with both numbers tappable. */
export const Line143 = () => (
  <>
    <Tel143 />, day and night (in English: <Tel143English />, 6–11 pm)
  </>
);

/**
 * A sentence with its "144" as a tap-to-call number: the first one after
 * "call " (so "If any 144 sign is there, call 144." links the number to
 * call), else the first one. Text without 144 is returned as it is.
 */
export const With144 = ({ text }: { text: string }) => {
  const m = /call 144/i.exec(text);
  const i = m ? m.index + 5 : text.indexOf('144');
  return i < 0 ? <>{text}</> : <>{text.slice(0, i)}<Tel144 />{text.slice(i + 3)}</>;
};

/** The shared self-harm steps (lib/helpNumbers selfHarmStepsText), with 143, its English line and 144 tappable. */
export const SelfHarmSteps = ({ who }: { who: string }) => (
  <>
    {SELF_HARM_143_PREFIX} <Line143 />{selfHarmDoctorToday(who)} <With144 text={SELF_HARM_144} />
  </>
);
