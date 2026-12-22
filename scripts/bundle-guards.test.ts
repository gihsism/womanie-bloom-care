import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Cheap source guards for the 2026-12-22 load-time work (docs/perf-2026-12-22.md).
describe('bundle guards', () => {
  it('npm run build fails when a first-load budget is exceeded', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.scripts.build).toMatch(/vite build && node scripts\/check-bundle-size\.mjs/);
    const check = readFileSync('scripts/check-bundle-size.mjs', 'utf8');
    expect(check).toMatch(/mainChunk: \d+/);
    expect(check).toMatch(/precache: \d+/);
  });

  it("Home's Today list reads pill types without the whole missed-pill guidance", () => {
    expect(readFileSync('src/lib/pillLog.ts', 'utf8')).not.toMatch(/from '\.\/missedPill'/);
  });

  it('the service worker trims its precache and caches the rest on first use', () => {
    const cfg = readFileSync('vite.config.ts', 'utf8');
    expect(cfg).toMatch(/manifestTransforms/);
    expect(cfg).toMatch(/cacheName: "womanie-chunks"/);
  });
});
