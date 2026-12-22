import { describe, it, expect } from 'vitest';
import { precacheFiles, trimPrecache, type ManifestChunk } from './precache-plan';

const m: Record<string, ManifestChunk> = {
  'index.html': {
    file: 'assets/index-a.js', isEntry: true, imports: ['_react.js'], css: ['assets/index-a.css'],
    dynamicImports: ['src/pages/Home.tsx', 'src/pages/doctor/DoctorDashboard.tsx', 'src/pages/dashboard/PrintDoc.tsx', 'src/pages/onboarding/ModeSetup.tsx'],
  },
  '_react.js': { file: 'assets/react-r.js' },
  'src/pages/Home.tsx': {
    file: 'assets/Home-h.js', imports: ['index.html', '_util.js'],
    dynamicImports: ['src/components/dashboard/CycleDialHero.tsx', 'src/components/records/MyCharts.tsx'],
  },
  '_util.js': { file: 'assets/util-u.js' },
  'src/components/dashboard/CycleDialHero.tsx': { file: 'assets/CycleDialHero-c.js', imports: ['_util.js'] },
  'src/components/records/MyCharts.tsx': { file: 'assets/MyCharts-m.js', imports: ['_charts.js'] },
  '_charts.js': { file: 'assets/charts-x.js' },
  'src/pages/doctor/DoctorDashboard.tsx': { file: 'assets/DoctorDashboard-d.js', imports: ['index.html'] },
  'src/pages/dashboard/PrintDoc.tsx': { file: 'assets/PrintDoc-p.js' },
  'src/pages/onboarding/ModeSetup.tsx': { file: 'assets/ModeSetup-o.js' },
};

describe('precache plan', () => {
  it('precaches the shell, patient pages, Home heroes; not rare lazy pieces', () => {
    const keep = precacheFiles(m);
    expect([...keep].sort()).toEqual(
      ['assets/CycleDialHero-c.js', 'assets/Home-h.js', 'assets/index-a.css', 'assets/index-a.js', 'assets/react-r.js', 'assets/util-u.js'],
    );
  });

  it('keeps HTML, CSS, fonts, icons and non-asset scripts; drops duplicate URLs', () => {
    const keep = precacheFiles(m);
    const entries = ['app.html', 'assets/index-a.js', 'assets/charts-x.js', 'fonts/f.woff2', 'pwa-512x512.png', 'pwa-512x512.png', 'registerSW.js']
      .map((url) => ({ url, revision: null }));
    expect(trimPrecache(entries, keep).map((e) => e.url)).toEqual(['app.html', 'assets/index-a.js', 'fonts/f.woff2', 'pwa-512x512.png', 'registerSW.js']);
  });
});
