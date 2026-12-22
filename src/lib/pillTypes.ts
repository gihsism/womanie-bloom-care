// Pill types and pack layout, split out of missedPill.ts (unchanged) so
// Home's "Today" list (pillLog.ts) can read them without downloading the
// whole missed-pill guidance on every first load. missedPill.ts re-exports
// everything here, so its importers are unchanged.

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

/** Pack days that hold hormone pills (the rest are a break / hormone-free pills). */
export const ACTIVE_DAYS: Record<PillType, number> = {
  combined: 21,
  'combined-24-4': 24,
  'pop-traditional': 28,
  'pop-desogestrel': 28,
  'pop-drospirenone': 24,
};
