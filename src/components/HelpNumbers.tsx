// Tappable Swiss help numbers, shared by the postpartum mood texts, the
// EPDS screener and the recovery check-in (QA 2026-12-21 review).
//   143  Die Dargebotene Hand, day and night (143.ch)
//   0800 143 000  its English line, "Support in English: Call 0800 143 000
//        from 6-11 pm" (143.ch, checked 2026-12-21)
//   144  ambulance / medical emergency

const LINK = 'underline underline-offset-2 font-medium whitespace-nowrap';

export const Tel143 = () => <a href="tel:143" className={LINK}>143</a>;
export const Tel144 = () => <a href="tel:144" className={LINK}>144</a>;
export const Tel143English = () => <a href="tel:+41800143000" className={LINK}>0800 143 000</a>;

/** "143, day and night (in English: 0800 143 000, 6–11 pm)" with both numbers tappable. */
export const Line143 = () => (
  <>
    <Tel143 />, day and night (in English: <Tel143English />, 6–11 pm)
  </>
);
