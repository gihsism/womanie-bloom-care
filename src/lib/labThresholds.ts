// One line per marker, shared by every card that compares it (lab insights
// on Records, the hormone cards, the cycle-update suggestions and the lab
// context behind the AI assistant). Before, prolactin, testosterone and AMH
// each had two or three different lines depending on the card (research
// round 23, docs/research-gaps.md). All values are in conventional units;
// Swiss SI results are converted first (lib/labUnits.ts), and her lab's own
// range or high / low flag still decides when the report gives one
// (lib/labRange.ts) -- these lines only apply when it does not.

/**
 * Prolactin above this (ng/mL; about 530 mIU/L) counts as raised. Endocrine
 * Society hyperprolactinaemia guideline 2011 (Melmed, JCEM 96:273): normal
 * women are below about 25 µg/L. Round 23: female upper limits are
 * assay-dependent, 23-29 ng/mL. Was 29 (insights), 25 (cycle card), 23
 * (context).
 */
export const PROLACTIN_HIGH_NG_ML = 25;

/** Prolactin above this (ng/mL) is marked urgent on the insight card (unchanged). */
export const PROLACTIN_VERY_HIGH_NG_ML = 100;

/**
 * Total testosterone above this (ng/dL; about 2.4 nmol/L) counts as raised.
 * Round 23: female upper limits are about 1.7-2.5 nmol/L (49-72 ng/dL)
 * depending on the assay; 70 ng/dL is the upper end. Was 50 (glucose +
 * testosterone insight), 70 (cycle card, context) and 86 (PCOS pattern).
 */
export const TESTOSTERONE_HIGH_NG_DL = 70;

/**
 * AMH below this (ng/mL; about 7.9 pmol/L) is "on the low side": ESHRE
 * Bologna criteria for a poor ovarian response use 0.5-1.1 ng/mL, and the
 * insight card already used 1.1. Was 1.0 in the cycle card and suggestions.
 */
export const AMH_LOW_NG_ML = 1.1;

/** AMH below this (ng/mL) gives the low-reserve suggestion high confidence (ESHRE Bologna lower bound). */
export const AMH_VERY_LOW_NG_ML = 0.5;

/**
 * AMH above this (ng/mL; about 36 pmol/L) counts as high. There is no agreed
 * cut-off for PCOS (2023 international PCOS guideline), so this is an app
 * line, chosen at the top of the usual range for women from 30 (Seifer 2011
 * age table, p95 5.5 ng/mL at 30-34) so that a normal young AMH is not
 * called "high". Was 3.5 (PCOS insight) and 5 (cycle card).
 */
export const AMH_HIGH_NG_ML = 5;
