// The result panels the document analysis sorts every lab value into
// (the "panel" list in the extraction prompt, api/analyze-document.ts).
// Kept in step with that prompt by labPanels.test.ts.
export const KNOWN_LAB_PANELS = [
  'CBC', 'Thyroid Panel', 'Metabolic Panel', 'Hormone Panel', 'Coagulation', 'Autoimmune',
  'Vitamins & Minerals', 'Immunology', 'Infection Screening', 'Liver Panel', 'Bone Markers',
  'Lipid Panel', 'Fertility Panel', 'Tumor Markers', 'Urinalysis', 'STI Screening', 'Other',
] as const;

/** URL slug for a panel name: "Vitamins & Minerals" -> "vitamins-and-minerals". */
export function panelSlug(panel: string): string {
  return panel
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Is /dashboard/panel/<slug> a real panel? Yes for every panel the analysis
 * can produce, and for any other panel name found in her own results
 * (older analyses may have used other names). Anything else is "not found".
 */
export function isKnownPanelSlug(slug: string | undefined, panelsInData: Iterable<string> = []): boolean {
  if (!slug) return false;
  for (const p of KNOWN_LAB_PANELS) if (panelSlug(p) === slug) return true;
  for (const p of panelsInData) if (panelSlug(p) === slug) return true;
  return false;
}
