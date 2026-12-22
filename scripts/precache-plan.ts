// Which JavaScript chunks the service worker downloads up front (precache).
//
// Before 2026-12-22 every chunk was precached: ~340 files / ~3.0 MB of JS
// that a phone fetched over mobile data right after the first visit, mostly
// screens that person never opens (other life stages' trackers, the doctor
// area, print views, charts, onboarding she has already finished).
//
// Now the precache holds what the first screens need: the app shell (entry
// + its static imports), each route page that patients use and its static
// imports, and Home's stage heroes + Log sheet (Home waits for them).
// Everything else (lazy tabs, dialogs, other stages' dashboards, charts,
// the doctor/admin area, print pages, onboarding) is cached the first time
// it is opened (runtimeCaching "womanie-chunks" in vite.config.ts), so it
// still works offline once seen.
//
// Pure functions over Vite's build manifest (dist/.vite/manifest.json), so
// they can be unit-tested (scripts/precache-plan.test.ts).

/** Route pages never precached: doctor/admin area, print views, onboarding, doctor auth. */
export const NOT_PRECACHED_ROUTES =
  /(^|\/|_)(doctor\/|admin\/|onboarding\/|Print[A-Z]|DoctorDashboard|PatientDetails|DoctorApprovals|DoctorLogIn|DoctorSignUp)/;

/** Lazy pieces of Home that are precached anyway: Home shows a skeleton until her hero and the Log sheet are in. */
export const HOME_LAZY_PRECACHED =
  /components\/dashboard\/(ModeHeroStat|PregnancyBodyMap|BabyBodyMap|CycleDialHero|PillRingHero|MenopauseBodyMap|IVFTimelineHero|LogSheet)\.tsx$/;

export type ManifestChunk = {
  file: string;
  name?: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
};

/** Output files (e.g. "assets/index-abc.js") to precache. */
export function precacheFiles(manifest: Record<string, ManifestChunk>): Set<string> {
  const keys = new Set<string>();
  const addStatic = (k: string) => {
    if (keys.has(k) || !manifest[k]) return;
    keys.add(k);
    for (const imp of manifest[k].imports ?? []) addStatic(imp);
  };
  const entry = Object.keys(manifest).find((k) => manifest[k].isEntry);
  if (!entry) throw new Error("precacheFiles: no entry chunk in the build manifest");
  addStatic(entry);
  for (const route of manifest[entry].dynamicImports ?? []) {
    const e = manifest[route];
    if (!e || NOT_PRECACHED_ROUTES.test(route) || NOT_PRECACHED_ROUTES.test(e.name ?? "")) continue;
    addStatic(route);
    for (const lazy of e.dynamicImports ?? []) if (HOME_LAZY_PRECACHED.test(lazy)) addStatic(lazy);
  }
  const files = new Set<string>();
  for (const k of keys) {
    files.add(manifest[k].file);
    for (const css of manifest[k].css ?? []) files.add(css);
  }
  return files;
}

/**
 * Workbox manifestTransform: keep every non-JS entry (HTML, CSS, fonts,
 * icons) and only the JS chunks precacheFiles() picks; drop duplicate URLs.
 */
export function trimPrecache<E extends { url: string }>(entries: E[], keep: Set<string>): E[] {
  const seen = new Set<string>();
  return entries.filter((e) => {
    if (seen.has(e.url)) return false;
    seen.add(e.url);
    return !e.url.endsWith(".js") || !e.url.startsWith("assets/") || keep.has(e.url);
  });
}
