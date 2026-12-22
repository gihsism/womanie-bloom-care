import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { precacheFiles, trimPrecache, type ManifestChunk } from './precache-plan';

const m: Record<string, ManifestChunk> = {
  'index.html': {
    file: 'assets/index-a.js', isEntry: true, imports: ['_react.js'], css: ['assets/index-a.css'],
    dynamicImports: ['src/pages/PatientDashboard.tsx', 'src/pages/MedicalHistory.tsx', 'src/pages/doctor/DoctorDashboard.tsx', 'src/pages/dashboard/PrintDoc.tsx', 'src/pages/onboarding/ModeSetup.tsx'],
  },
  '_react.js': { file: 'assets/react-r.js' },
  'src/pages/PatientDashboard.tsx': {
    file: 'assets/PatientDashboard-h.js', imports: ['index.html', '_util.js'],
    dynamicImports: ['src/components/dashboard/CycleDialHero.tsx'],
  },
  '_util.js': { file: 'assets/util-u.js' },
  'src/components/dashboard/CycleDialHero.tsx': { file: 'assets/CycleDialHero-c.js', imports: ['_util.js'] },
  'src/pages/MedicalHistory.tsx': { file: 'assets/MedicalHistory-r.js', imports: ['index.html'], dynamicImports: ['src/components/records/MyCharts.tsx'] },
  'src/components/records/MyCharts.tsx': { file: 'assets/MyCharts-m.js', imports: ['_charts.js'] },
  '_charts.js': { file: 'assets/charts-x.js' },
  'src/pages/doctor/DoctorDashboard.tsx': { file: 'assets/DoctorDashboard-d.js', imports: ['index.html'] },
  'src/pages/dashboard/PrintDoc.tsx': { file: 'assets/PrintDoc-p.js' },
  'src/pages/onboarding/ModeSetup.tsx': { file: 'assets/ModeSetup-o.js' },
};

describe('precache plan', () => {
  it("precaches the shell, patient pages, Home's lazy pieces; not other pages' lazy tabs or rare areas", () => {
    const keep = precacheFiles(m);
    expect([...keep].sort()).toEqual(
      ['assets/CycleDialHero-c.js', 'assets/MedicalHistory-r.js', 'assets/PatientDashboard-h.js', 'assets/index-a.css', 'assets/index-a.js', 'assets/react-r.js', 'assets/util-u.js'],
    );
  });

  it('keeps HTML, CSS, fonts, icons and non-asset scripts; drops duplicate URLs', () => {
    const keep = precacheFiles(m);
    const entries = ['app.html', 'assets/index-a.js', 'assets/charts-x.js', 'fonts/f.woff2', 'pwa-512x512.png', 'pwa-512x512.png', 'registerSW.js']
      .map((url) => ({ url, revision: null }));
    expect(trimPrecache(entries, keep).map((e) => e.url)).toEqual(['app.html', 'assets/index-a.js', 'fonts/f.woff2', 'pwa-512x512.png', 'registerSW.js']);
  });
});

// Every lazy import written in Home and the Stage tab must be precached, so
// her stage cards (warning signs, trigger timer, missed-pill guidance,
// recovery check-in...) open offline. Built from the page sources, so a new
// card is covered without editing this test.
const PAGE_SOURCES = ['src/pages/PatientDashboard.tsx', 'src/pages/dashboard/StagePage.tsx'];
const lazyImports = (src: string) =>
  [...readFileSync(src, 'utf8').matchAll(/import\(\s*['"]@\/([^'"]+)['"]\s*\)/g)].map((x) => `src/${x[1]}`);
const asKey = (p: string, all: string[]) => all.find((f) => f === p || f.startsWith(`${p}.`)) ?? `${p}.tsx`;

describe('Home and Stage tab lazy imports are all precached', () => {
  it('from the sources (manifest shaped like a Vite build)', () => {
    const files = PAGE_SOURCES.flatMap((p) => lazyImports(p));
    expect(files.length).toBeGreaterThan(30);
    const known = files.map((f) => ['.tsx', '.ts'].map((e) => f + e)).flat().filter((f) => existsSync(f));
    const man: Record<string, ManifestChunk> = {
      'index.html': { file: 'assets/index.js', isEntry: true, dynamicImports: PAGE_SOURCES },
      '_shared.js': { file: 'assets/shared.js' },
      'src/components/Nested.tsx': { file: 'assets/Nested.js' },
    };
    for (const page of PAGE_SOURCES) {
      man[page] = { file: `assets/${page}.js`, imports: ['index.html'], dynamicImports: lazyImports(page).map((f) => asKey(f, known)) };
    }
    for (const f of files) {
      const k = asKey(f, known);
      man[k] = { file: `assets/${k}.js`, imports: ['_shared.js', 'index.html'], dynamicImports: ['src/components/Nested.tsx'] };
    }
    const keep = precacheFiles(man);
    for (const f of files) expect(keep, f).toContain(`assets/${asKey(f, known)}.js`);
    expect(keep).toContain('assets/shared.js');
    expect(keep).toContain('assets/Nested.js'); // a tab/dialog inside a card
  });

  const swPath = 'dist/sw.js';
  const manPath = 'dist/.vite/manifest.json';
  it.runIf(existsSync(swPath) && existsSync(manPath))('in the last build: sw.js lists every lazy chunk of Home and the Stage tab', () => {
    const sw = readFileSync(swPath, 'utf8');
    const man = JSON.parse(readFileSync(manPath, 'utf8')) as Record<string, ManifestChunk>;
    const pages = Object.keys(man).filter((k) => ['PatientDashboard', 'StagePage'].includes(man[k].name ?? '') && (man[k].dynamicImports ?? []).length);
    expect(pages.length).toBe(2);
    for (const p of pages) for (const d of man[p].dynamicImports ?? []) expect(sw, d).toContain(`url:"${man[d].file}"`);
  });
});
