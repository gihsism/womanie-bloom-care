import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// Fonts are self-hosted (scripts/self-host-fonts.mjs). An @font-face
// pointing at a file that is not there would silently fall back to
// Georgia / system fonts, so check every reference.
const root = resolve(__dirname, '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const css = readFileSync(resolve(root, 'src/fonts.css'), 'utf8');
const vercel = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8')) as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };

describe('self-hosted fonts', () => {
  it('every @font-face file exists, with swap so text shows at once', () => {
    const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(5);
    for (const u of urls) expect(existsSync(resolve(root, 'public' + u)), u).toBe(true);
    expect(css.match(/@font-face/g)!.length).toBe(css.match(/font-display: swap;/g)!.length);
    for (const fam of ['Fraunces', 'Jost', 'DM Mono']) expect(css).toContain(`font-family: '${fam}'`);
  });

  it('no render-blocking Google Fonts stylesheet is left', () => {
    expect(html).not.toContain('fonts.googleapis.com');
  });

  it('fonts are not preloaded (measured: it delayed the headline on slow 4G)', () => {
    expect(html).not.toMatch(/rel="preload"[^>]*\/fonts\//);
  });

  it('font files are cached long term (their names carry the font version)', () => {
    const rule = vercel.headers.find((h) => h.source === '/fonts/(.*)');
    expect(rule?.headers.find((h) => h.key === 'Cache-Control')?.value).toContain('max-age=31536000');
    // Later rules win in vercel.json: it must come after the catch-all no-cache rule.
    const idx = (src: string) => vercel.headers.findIndex((h) => h.source === src);
    expect(idx('/fonts/(.*)')).toBeGreaterThan(idx('/((?!api/|assets/).*)'));
  });
});
