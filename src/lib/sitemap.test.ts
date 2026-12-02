import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { PUBLIC_PAGE_META, SITE_ORIGIN } from './publicPageMeta';

const root = resolve(__dirname, '../..');
const sitemap = readFileSync(resolve(root, 'public/sitemap.xml'), 'utf8');
const robots = readFileSync(resolve(root, 'public/robots.txt'), 'utf8');
const app = readFileSync(resolve(root, 'src/App.tsx'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const paths = locs.map((l) => l.slice(SITE_ORIGIN.length) || '/');

// Public pages deliberately left out of search: log-in screens and the
// doctor finder (signed-out visitors are sent to log in).
const NOT_FOR_SEARCH = new Set(['/auth/login', '/auth/doctor-login', '/auth/select-type', '/find-doctor']);

describe('sitemap.xml', () => {
  it('lists only womanie.info pages, once each', () => {
    expect(locs.length).toBeGreaterThan(5);
    for (const l of locs) expect(l.startsWith(SITE_ORIGIN + '/')).toBe(true);
    expect(new Set(locs).size).toBe(locs.length);
  });

  it('every listed page is a real route with its own title and description', () => {
    for (const p of paths) {
      expect(Object.keys(PUBLIC_PAGE_META), `${p} has no entry in publicPageMeta.ts`).toContain(p);
      expect(app, `${p} is not a route in App.tsx`).toContain(`path="${p}"`);
    }
  });

  it('every public page is either in the sitemap or knowingly left out', () => {
    for (const p of Object.keys(PUBLIC_PAGE_META)) {
      if (!NOT_FOR_SEARCH.has(p)) expect(paths, `add ${p} to public/sitemap.xml`).toContain(p);
    }
  });

  it('never lists a signed-in page', () => {
    for (const p of paths) expect(p).not.toMatch(/^\/(dashboard|doctor|admin|api|onboarding)\b/);
  });
});

describe('robots.txt', () => {
  it('points crawlers at the sitemap and keeps private areas out', () => {
    expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
    for (const d of ['/dashboard', '/doctor/', '/admin/', '/api/']) expect(robots).toContain(`Disallow: ${d}`);
    expect(robots).toMatch(/User-agent: \*\s*\nAllow: \//);
  });
});
