import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { APP_SHELL_FILE, PRELOADED_FONT, PRERENDER_ROUTES, buildPrerenderedPage, canHydrate, htmlFileFor } from './prerender';
import { publicPageHead } from './publicPageMeta';

// Build-time pre-render of the public pages: the HTML around the rendered
// markup, which routes get it, and how Vercel / the service worker route
// everything else to the untouched app shell.
const root = resolve(__dirname, '../..');
const template = readFileSync(resolve(root, 'index.html'), 'utf8');
const vercel = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8')) as {
  rewrites: Array<{ source: string; destination: string }>;
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
};
const sitemap = readFileSync(resolve(root, 'public/sitemap.xml'), 'utf8');
const viteConfig = readFileSync(resolve(root, 'vite.config.ts'), 'utf8');

const inlineScripts = (html: string) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

describe('pre-rendered page HTML', () => {
  const page = buildPrerenderedPage(template, '/about', '<main><h1>Built by women who needed it</h1></main>');

  it('carries the page markup inside #root, marked with its route', () => {
    expect(page).toContain('<div id="root" data-prerendered="/about"><main><h1>Built by women who needed it</h1></main></div>');
  });

  it("has the page's own title, description, canonical link and og tags (SEO)", () => {
    const head = publicPageHead('/about');
    expect(page).toContain(`<title>${head.title}</title>`);
    expect(page).toContain(`<meta name="description" content="${head.description}" />`);
    expect(page).toContain(`<meta property="og:title" content="${head.title}" />`);
    expect(page).toContain(`<meta property="og:description" content="${head.description}" />`);
    expect(page).toContain('<meta property="og:url" content="https://womanie.info/about" />');
    expect(page).toContain('<link rel="canonical" href="https://womanie.info/about" />');
    // One of each, not a second copy next to the home page's.
    expect(page.match(/<title>/g)).toHaveLength(1);
    expect(page.match(/name="description"/g)).toHaveLength(1);
  });

  it('preloads only the reading font (Jost latin), a file that exists and fonts.css uses', () => {
    expect(page.match(/rel="preload"/g)).toHaveLength(1);
    expect(page).toContain(`<link rel="preload" href="${PRELOADED_FONT}" as="font" type="font/woff2" crossorigin />`);
    expect(existsSync(resolve(root, 'public' + PRELOADED_FONT))).toBe(true);
    expect(readFileSync(resolve(root, 'src/fonts.css'), 'utf8')).toContain(`url(${PRELOADED_FONT})`);
  });

  it('drops the launch splash (it would cover the ready page)', () => {
    expect(template).toContain('id="app-splash"');
    expect(page).not.toContain('<div id="app-splash"');
  });

  it('keeps the inline scripts byte for byte, so the CSP hashes still allow them', () => {
    const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
    const scripts = inlineScripts(page);
    expect(scripts).toEqual(inlineScripts(template));
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) {
      expect(csp).toContain(`'sha256-${createHash('sha256').update(s).digest('base64')}'`);
    }
  });

  it('escapes text that would break the HTML', () => {
    const html = buildPrerenderedPage(template, '/', '');
    expect(html).not.toMatch(/content="[^"]*<[^"]*"/);
  });

  it('fails the build loudly when index.html no longer has what it replaces', () => {
    expect(() => buildPrerenderedPage(template.replace('<div id="root"></div>', '<div id="app"></div>'), '/', 'x')).toThrow(/#root/);
    expect(() => buildPrerenderedPage(template.replace(/<title>.*<\/title>/, ''), '/', 'x')).toThrow(/title/);
  });
});

describe('which routes are pre-rendered', () => {
  it('only public pages: never the signed-in app, doctor area, auth, onboarding or admin', () => {
    for (const r of PRERENDER_ROUTES) {
      expect(r).not.toMatch(/^\/(dashboard|doctor|doctors|auth|onboarding|admin|api|health-statistics|find-doctor|welcome)(\/|$)/);
    }
  });

  it('includes the landing, about, pricing, privacy and blog pages, all listed in the sitemap', () => {
    for (const r of ['/', '/about', '/pricing', '/privacy', '/blog']) expect(PRERENDER_ROUTES).toContain(r);
    for (const r of PRERENDER_ROUTES) expect(sitemap).toContain(`<loc>https://womanie.info${r}</loc>`);
  });

  it('file names: "/" is index.html, the rest <route>.html; none is the app shell', () => {
    expect(htmlFileFor('/')).toBe('index.html');
    expect(htmlFileFor('/for-doctors')).toBe('for-doctors.html');
    const files = PRERENDER_ROUTES.map(htmlFileFor);
    expect(new Set(files).size).toBe(files.length);
    expect(files).not.toContain(APP_SHELL_FILE);
  });
});

describe('serving: Vercel and the service worker', () => {
  const catchAllIndex = vercel.rewrites.findIndex((r) => r.source === '/((?!api/|assets/).*)');

  it('every other path still gets the empty app shell (app.html)', () => {
    expect(vercel.rewrites[catchAllIndex].destination).toBe(`/${APP_SHELL_FILE}`);
    expect(catchAllIndex).toBe(vercel.rewrites.length - 1);
  });

  it('each pre-rendered page has its own rewrite, ahead of the catch-all', () => {
    for (const r of PRERENDER_ROUTES) {
      const i = vercel.rewrites.findIndex((w) => w.source === r);
      expect(i, r).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(catchAllIndex);
      expect(vercel.rewrites[i].destination).toBe(`/${htmlFileFor(r)}`);
    }
    // Nothing else is sent to a pre-rendered file.
    const prerenderedFiles = new Set(PRERENDER_ROUTES.map((r) => `/${htmlFileFor(r)}`));
    expect(vercel.rewrites.filter((w) => prerenderedFiles.has(w.destination))).toHaveLength(PRERENDER_ROUTES.length);
  });

  it('the API rewrite is unchanged and comes first', () => {
    expect(vercel.rewrites[0]).toEqual({ source: '/api/:path((?!router$).*)', destination: '/api/router?__route=:path' });
  });

  it('the service worker opens app routes on the app shell, not on a pre-rendered page', () => {
    expect(viteConfig).toMatch(/navigateFallback:\s*"app\.html"/);
    expect(viteConfig).toContain('navigateFallbackDenylist: [/^\\/api\\//, /^\\/~oauth/]');
  });
});

describe('canHydrate (main.tsx)', () => {
  const el = (route: string | null, children = true) => ({
    getAttribute: () => route,
    hasChildNodes: () => children,
  });

  it('hydrates only markup made for the route being opened', () => {
    expect(canHydrate(el('/about'), '/about')).toBe(true);
    expect(canHydrate(el('/about'), '/about/')).toBe(true);
    expect(canHydrate(el('/'), '/')).toBe(true);
  });

  it('renders from scratch on the app shell or a mismatched page', () => {
    expect(canHydrate(el(null, false), '/dashboard')).toBe(false);
    expect(canHydrate(el('/'), '/dashboard')).toBe(false);
    expect(canHydrate(el('/about'), '/about-us')).toBe(false);
    expect(canHydrate(el('/about', false), '/about')).toBe(false);
  });
});
