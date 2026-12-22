// "Recommended for your stage" on Find a doctor, before a first period:
// paediatricians and paediatric / adolescent gynaecology (pädiatrie
// schweiz), and gynaecologists. Matched as lower-case substrings of the
// doctor's specialties and bio. No bare 'kinder': it matches
// "Kinderwunsch" (fertility), medical review 2026-12-22.
export const PRE_MENSTRUAL_DOCTOR_KEYWORDS: string[] = [
  'paediatr', 'pediatr', 'pädiat', 'pédiatr', 'adolescent',
  'kinderarzt', 'kinderärzt', 'kinder- und jugend', 'kindergyn', 'jugendgyn',
  'gynecolog', 'gynaecolog', 'gynäkolog', 'gynécolog',
];

export function matchesStageKeywords(keywords: string[], specialties: string[], bio: string): boolean {
  const hay = [...specialties, bio].join(' ').toLowerCase();
  return keywords.some(k => hay.includes(k));
}
