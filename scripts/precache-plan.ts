// Which JavaScript chunks the service worker downloads up front (precache).
//
// Before 2026-12-22 every chunk was precached: ~340 files / ~3.0 MB of JS
// that a phone fetched over mobile data right after the first visit, mostly
// screens that person never opens (other life stages' trackers, the doctor
// area, print views, charts, onboarding she has already finished).
//
// Now the precache holds what the first screens need: the app shell (entry
// + its static imports), each route page that patients use and its static
// imports, and Home and the Stage tab with everything they lazy-load
// (heroes, Log sheet, every stage card). Everything else (other pages' lazy
// tabs and dialogs, the doctor/admin area, print pages, onboarding) is cached the first time
// it is opened (runtimeCaching "womanie-chunks" in vite.config.ts), so it
// still works offline once seen.
//
// Pure functions over Vite's build manifest (dist/.vite/manifest.json), so
// they can be unit-tested (scripts/precache-plan.test.ts).

/** Route pages never precached: doctor/admin area, print views, onboarding, doctor auth. */
export const NOT_PRECACHED_ROUTES =
  /(^|\/|_)(doctor\/|admin\/|onboarding\/|Print[A-Z]|DoctorDashboard|PatientDetails|DoctorApprovals|DoctorLogIn|DoctorSignUp)/;

/**
 * Route pages precached with everything they lazy-load too (cards, heroes,
 * the Log sheet, dialogs inside them): Home and the Stage tab hold her
 * day-to-day safety content (warning signs, trigger timer, missed-pill
 * guidance, recovery check-in), which must open offline even if she never
 * opened that card online. Taken from the build manifest, so a new card
 * added to StagePage.tsx is precached automatically.
 */
export const FULLY_PRECACHED_ROUTES = /(^|\/|_)(PatientDashboard|StagePage)([.-]|$)/;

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
  // Static + lazy imports, all the way down (never back up into the entry,
  // whose lazy imports are every route).
  const done = new Set<string>();
  const addAll = (k: string) => {
    if (k === entry || done.has(k) || !manifest[k]) return;
    done.add(k);
    keys.add(k);
    for (const imp of manifest[k].imports ?? []) addAll(imp);
    for (const lazy of manifest[k].dynamicImports ?? []) addAll(lazy);
  };
  addStatic(entry);
  for (const route of manifest[entry].dynamicImports ?? []) {
    const e = manifest[route];
    if (!e || NOT_PRECACHED_ROUTES.test(route) || NOT_PRECACHED_ROUTES.test(e.name ?? "")) continue;
    if (FULLY_PRECACHED_ROUTES.test(route) || FULLY_PRECACHED_ROUTES.test(e.name ?? "")) addAll(route);
    else addStatic(route);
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
