// One line per marker, shared by every card that compares it (lab insights
// on Records, the hormone cards, the cycle-update suggestions and the lab
// context behind the AI assistant). Before, prolactin, testosterone and AMH
// each had two or three different lines depending on the card (research
// rounds 23 and 24, docs/research-gaps.md). All values are in conventional units;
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

// No second "very high" prolactin line: the old "urgent" mark above 100 ng/mL
// had no source (round 24). A raised prolactin is always "attention" (calm,
// see your doctor); the guideline treats levels above about 250 ng/mL as
// strongly suggestive of a prolactinoma, which the card names in words.

/**
 * Total testosterone above this (ng/dL; 2.0 nmol/L x 28.84 = 57.7) counts as
 * raised. Round 24: mass-spec (LC-MS/MS) reference range for women aged
 * 20-80 is 0.35-1.97 nmol/L (Haring 2012, JCEM, PMID 22162468); the 2023
 * international PCOS guideline gives no single cut-off and prefers
 * assay-specific ranges. Immunoassays read higher, so her lab's range wins
 * when it has one. Was 70 (round 23), before that 50 / 70 / 86.
 */
export const TESTOSTERONE_HIGH_NG_DL = 58;

/**
 * AMH below this (ng/mL; about 7.9 pmol/L) is "on the low side": ESHRE
 * Bologna criteria for a poor ovarian response use 0.5-1.1 ng/mL, and the
 * insight card already used 1.1. Was 1.0 in the cycle card and suggestions.
 */
export const AMH_LOW_NG_ML = 1.1;

/** AMH below this (ng/mL) gives the low-reserve suggestion high confidence (ESHRE Bologna lower bound). */
export const AMH_VERY_LOW_NG_ML = 0.5;

// No fixed "high AMH" line (round 24): the 2023 international PCOS guideline
// (library pmid-37589624) lets AMH stand in for the ovary scan in adults but
// gives no agreed cut-off, and assays differ. Cards mention a high AMH only
// when her lab itself flags it high (lib/labRange.ts). Was 3.5 and 5 ng/mL.
