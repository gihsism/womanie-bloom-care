// Build-time pre-render of the public (signed-out) pages.
//
// `vite build` renders these routes to static HTML (scripts/vite-plugin-
// prerender.ts) so a phone sees the page text before the app code has
// downloaded; React then hydrates it. Everything else (the signed-in app,
// doctor area, auth, onboarding) keeps the empty app shell, served as
// app.html by vercel.json and as the service worker's navigation fallback.
//
// Only pages whose first render does not depend on the visitor (no data
// fetch, no device check) belong here: the server and the browser must
// produce the same markup or hydration fails.

import { publicPageHead, type PublicPath } from './publicPageMeta';

export const PRERENDER_ROUTES = [
  '/',
  '/product',
  '/for-patients',
  '/for-doctors',
  '/about',
  '/pricing',
  '/blog',
  '/privacy',
  '/community',
] as const satisfies readonly PublicPath[];

export type PrerenderRoute = (typeof PRERENDER_ROUTES)[number];

/** The untouched app shell for every other route. */
export const APP_SHELL_FILE = 'app.html';

/**
 * The reading font (Jost, latin) the first paragraph is drawn in. On a
 * pre-rendered page the text is on screen before the app code, so the font
 * arriving late re-draws it and becomes the "largest paint" (measured on
 * slow 4G: 2.5 s without, 1.9 s with this preload). Only this one 26 KB
 * file: preloading both fonts was measured slower (index.html note), and
 * the app shell keeps no preload since its text waits for the code anyway.
 */
export const PRELOADED_FONT = '/fonts/jost-v20-latin.woff2';

/** dist file for a pre-rendered route: "/" -> index.html, "/about" -> about.html. */
export function htmlFileFor(route: PrerenderRoute): string {
  return route === '/' ? 'index.html' : `${route.slice(1)}.html`;
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function replaceOnce(html: string, pattern: RegExp, replacement: string, what: string): string {
  if (!pattern.test(html)) {
    throw new Error(`prerender: ${what} not found in index.html (template changed?)`);
  }
  return html.replace(pattern, () => replacement);
}

/**
 * The built index.html (the app shell) with the page's own <head> tags and
 * its rendered markup inside #root. The launch splash is dropped: it would
 * cover the ready page until the app code ran, which is the delay this
 * removes. `data-prerendered` tells main.tsx which route the markup is for.
 */
export function buildPrerenderedPage(template: string, route: PrerenderRoute, appHtml: string): string {
  const head = publicPageHead(route);
  const title = escapeText(head.title);
  const description = escapeAttr(head.description);
  const url = escapeAttr(head.url);
  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, '<title>');
  html = replaceOnce(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`, 'meta description');
  html = replaceOnce(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${escapeAttr(head.title)}" />`, 'og:title');
  html = replaceOnce(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}" />`, 'og:description');
  html = replaceOnce(html, /<\/head>/, `  <meta property="og:url" content="${url}" />\n    <link rel="canonical" href="${url}" />\n  </head>`, '</head>');
  html = replaceOnce(html, /<meta charset="UTF-8" \/>/, `<meta charset="UTF-8" />\n    <link rel="preload" href="${PRELOADED_FONT}" as="font" type="font/woff2" crossorigin />`, 'meta charset');
  html = replaceOnce(html, /\s*<div id="app-splash"[^>]*>[\s\S]*?<\/div>/, '', 'launch splash');
  html = replaceOnce(html, /<div id="root"><\/div>/, `<div id="root" data-prerendered="${escapeAttr(route)}">${appHtml}</div>`, 'empty #root');
  return html;
}

/**
 * Which markup main.tsx may hydrate: only markup pre-rendered for the very
 * route being opened. Anything else (an empty shell, or a page served for
 * the wrong path by some fallback) is rendered from scratch.
 */
export function canHydrate(root: { getAttribute(name: string): string | null; hasChildNodes(): boolean }, pathname: string): boolean {
  const route = root.getAttribute('data-prerendered');
  if (!route || !root.hasChildNodes()) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return path === route;
}
