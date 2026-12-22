// Trying to conceive: the cycle-phase tips that are shared with period
// tracking (QA 2026-12-22). The luteal-phase food tip and the PMS prep tip
// say "Reduce caffeine + alcohol if you're sensitive", which on the
// trying-to-conceive stage page contradicts the "Getting ready for
// pregnancy" checklist ("No alcohol is the safest choice while trying")
// in exactly the days after ovulation when she may already be pregnant.
//
// Sources (fetched 2026-12-22): Eidgenössische Ernährungskommission (EEK),
// "Ernährung in den ersten 1000 Lebenstagen" (BLV, 2015): "Frauen, die
// eine Schwangerschaft planen und Schwangere sollten auf den Konsum von
// Alkohol ganz verzichten"; "Koffein sollte nicht mehr als 200 mg/d
// konsumiert werden"; "von koffeinhaltigen Energydrinks gänzlich
// abgeraten". The 1-2 cups of coffee example is the BLV figure the
// pregnancy nutrition card already uses.

export const TTC_ALCOHOL_CAFFEINE_TIP =
  'Trying to conceive: no alcohol while trying is the safest choice; in these days you could already be pregnant. Keep caffeine to 200 mg a day at most (about 1 to 2 cups of coffee) and avoid energy drinks (Swiss Federal Nutrition Commission).';

/** True for the general "reduce caffeine + alcohol" tip. */
const isCaffeineAlcoholTip = (t: string) => /caffeine/i.test(t) && /alcohol/i.test(t);

/** The tips as shown on a stage: on 'conception' the caffeine + alcohol tip becomes the trying-to-conceive one. */
export function tipsForStage(tips: readonly string[], mode: string | null | undefined): string[] {
  if (mode !== 'conception') return [...tips];
  return tips.map(t => (isCaffeineAlcoholTip(t) ? TTC_ALCOHOL_CAFFEINE_TIP : t));
}
