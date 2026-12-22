import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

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

  // A fake build whose entry chunk is over the mainChunk budget.
  const fakeDist = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'wbc-size-'));
    mkdirSync(path.join(dir, '.vite'), { recursive: true });
    mkdirSync(path.join(dir, 'assets'));
    const srcs = [...readFileSync('scripts/check-bundle-size.mjs', 'utf8').matchAll(/"(src\/[^"]+\.tsx)"/g)].map((x) => x[1]);
    const man: Record<string, unknown> = { 'index.html': { file: 'assets/index.js', isEntry: true } };
    writeFileSync(path.join(dir, 'assets/index.js'), randomBytes(60 * 1024)); // incompressible: ~60 KB gzip
    srcs.forEach((src, i) => {
      man[src] = { file: `assets/p${i}.js`, isDynamicEntry: true, imports: ['index.html'] };
      writeFileSync(path.join(dir, `assets/p${i}.js`), 'export{}');
    });
    writeFileSync(path.join(dir, '.vite/manifest.json'), JSON.stringify(man));
    return dir;
  };
  const runCheck = (dist: string, env: Record<string, string | undefined>) =>
    spawnSync(process.execPath, ['scripts/check-bundle-size.mjs', `--dist=${dist}`], { env: { ...process.env, VERCEL: undefined, ...env }, encoding: 'utf8' });

  it('over budget: fails locally / in tests, only warns on Vercel', () => {
    const dist = fakeDist();
    const local = runCheck(dist, {});
    expect(local.stderr).toMatch(/OVER BUDGET: mainChunk/);
    expect(local.status).toBe(1);
    const vercel = runCheck(dist, { VERCEL: '1' });
    expect(vercel.stderr).toMatch(/OVER BUDGET: mainChunk/);
    expect(vercel.status).toBe(0);
  });

  // After `npx vite build`, the test run fails too when the build is over budget.
  it.runIf(existsSync('dist/.vite/manifest.json'))('the last build is within every budget', () => {
    const r = runCheck('dist', {});
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });
});
