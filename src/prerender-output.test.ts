import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, PRERENDER_ROUTES, buildPrerenderedPage } from './entry-prerender';
import { PUBLIC_PAGE_META } from './lib/publicPageMeta';

// Renders each public page with the real app tree, as `vite build` does
// (scripts/vite-plugin-prerender.ts), and checks the static HTML a visitor
// or a search engine gets before any JavaScript runs.
const template = readFileSync(resolve(__dirname, '../index.html'), 'utf8');

const HEADINGS: Record<(typeof PRERENDER_ROUTES)[number], string> = {
  '/': 'Know what your lab results actually say',
  '/product': 'Your cycle, your body, your records',
  '/for-patients': 'Finally Understand Your Medical Results',
  '/for-doctors': "Your patient's records, ready before she walks in",
  '/about': 'Built by women who needed it',
  '/pricing': 'Simple, Transparent Pricing',
  '/blog': "Women's Health Blog",
  '/privacy': 'Privacy & Security',
  '/community': 'Women at the same stage as you',
};

const textOf = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

describe('pre-rendered public pages', () => {
  const pages = new Map<string, string>();

  it.each(PRERENDER_ROUTES)('%s renders its page, not the loader or the 404', async (route) => {
    const markup = await render(route);
    pages.set(route, markup);
    const h1 = markup.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    expect(h1, route).not.toBeNull();
    expect(textOf(h1![1]).replace(/\s+/g, ' ').trim()).toContain(HEADINGS[route]);
    expect(markup).not.toContain('Loading...');
    expect(markup).not.toMatch(/Page not found|>404</);
    // The visible text includes the words the meta description is made of
    // (the home page's description comes from index.html instead).
    if (route !== '/') {
      const text = textOf(markup).replace(/\s+/g, ' ');
      for (const part of PUBLIC_PAGE_META[route].parts) expect(text, route).toContain(part.replace(/[.]$/, '').slice(0, 20));
    }
    // No inline scripts from React: the CSP only allows the hashed ones.
    expect(markup).not.toContain('<script');
  }, 30_000);

  it('the complete file has the SEO tags and the hydratable markup', async () => {
    const html = buildPrerenderedPage(template, '/pricing', pages.get('/pricing') ?? (await render('/pricing')));
    expect(html).toContain('<title>Pricing — Womanie</title>');
    expect(html).toContain('<link rel="canonical" href="https://womanie.info/pricing" />');
    expect(html).toMatch(/<div id="root" data-prerendered="\/pricing"><!--\$-->/);
    expect(html).toContain('Simple, Transparent Pricing');
  });

  it('signed-out first visit: no account-only navigation in the static page', async () => {
    const markup = pages.get('/') ?? (await render('/'));
    expect(markup).not.toContain('data-testid="consent-gate"');
    expect(markup).not.toContain('aria-label="Main"'); // the dashboard tab bar
  });
});
