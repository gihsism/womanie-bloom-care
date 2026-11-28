import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, mockAccount, resolveTokens } from './fixtures';
import type { Row } from './mock-api';

// Colour contrast in light AND dark (axe-core's color-contrast rule,
// WCAG AA: 4.5:1 for body text, 3:1 for large text) on the patient
// screens people use every day, at 390 px: Home without and with a baby,
// the six Baby tabs, Results, Visits, Ask AI (with an answer) and Me.
// "Dark" = the OS asks for dark (prefers-color-scheme) plus the `.dark`
// class on <html>, so the `.dark` tokens in src/index.css and every
// `dark:` utility are checked too. Unlike a11y.spec.ts, contrast is not a
// known exception here: any finding fails, with its colours and ratio.

const AXE = join(dirname(fileURLToPath(import.meta.url)), 'vendor', 'axe.min.js');

interface Miss { where: string; target: string; text: string; fg: string; bg: string; ratio: number; needed: number }

async function contrast(page: Page, where: string): Promise<Miss[]> {
  await page.waitForLoadState('networkidle');
  // Fade-ins and colour transitions would be measured half way.
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
  await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => {
    type Node = { target: string[]; html: string; any: { data?: { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string } }[] };
    type AxeResult = { violations: { nodes: Node[] }[] };
    const run = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<AxeResult> } }).axe.run;
    const r = await run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
    return r.violations.flatMap((v) => v.nodes.map((n) => {
      const d = n.any[0]?.data ?? {};
      const el = document.querySelector(n.target.join(' '));
      return {
        target: n.target.join(' '),
        text: (el?.textContent ?? n.html).trim().replace(/\s+/g, ' ').slice(0, 50),
        fg: d.fgColor ?? '?', bg: d.bgColor ?? '?',
        ratio: d.contrastRatio ?? 0, needed: Number.parseFloat(d.expectedContrastRatio ?? '4.5'),
      };
    }));
  });
  found.push(...await svgTextAndFields(page));
  return found.map((f) => ({ where, ...f }));
}

/**
 * What axe's rule does not look at: text inside SVG (chart axis labels,
 * the cycle dial) at 4.5:1 (3:1 when large), and the border that marks out
 * a form field (input, textarea, select trigger) at 3:1 against what is
 * around it (WCAG 1.4.11), unless the field's own fill already stands out.
 * The background is the first solid colour up the tree, as axe does.
 */
function svgTextAndFields(page: Page) {
  return page.evaluate(() => {
    type RGBA = [number, number, number, number];
    const parse = (c: string): RGBA | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const over = (top: RGBA, under: RGBA): RGBA => {
      const a = top[3] + under[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const mix = (i: number) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a;
      return [mix(0), mix(1), mix(2), a];
    };
    const background = (el: Element | null): RGBA => {
      let acc: RGBA = [0, 0, 0, 0];
      for (let e = el; e; e = e.parentElement) {
        const bg = parse(getComputedStyle(e).backgroundColor);
        if (bg && bg[3] > 0) acc = over(acc, bg);
        if (acc[3] >= 0.999) return acc;
      }
      return over(acc, [255, 255, 255, 1]);
    };
    const lum = ([r, g, b]: RGBA) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: RGBA, b: RGBA) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const round = (n: number) => Math.round(n * 100) / 100;
    const hex = (c: RGBA) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const opacity = (el: Element) => { let o = 1; for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
    const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const name = (el: Element) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '')
      + (el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : '')
      + (el.getAttribute('aria-label') ? `[aria-label="${el.getAttribute('aria-label')}"]` : '');
    const out: { target: string; text: string; fg: string; bg: string; ratio: number; needed: number }[] = [];

    for (const t of document.querySelectorAll('svg text')) {
      const text = (t.textContent ?? '').trim();
      if (!text || !visible(t)) continue;
      const cs = getComputedStyle(t);
      const fill = parse(cs.fill);
      if (!fill) continue;
      const svg = t.closest('svg')!;
      const bg = background(svg);
      const fg = over([fill[0], fill[1], fill[2], fill[3] * Number(cs.fillOpacity) * opacity(t)], bg);
      const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
      const needed = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
      const r = ratio(fg, bg);
      if (r < needed) out.push({ target: `${name(svg.parentElement ?? svg)} svg text`, text: text.slice(0, 50), fg: hex(fg), bg: hex(bg), ratio: round(r), needed });
    }
    const fields = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea, button[role=combobox]';
    for (const f of document.querySelectorAll(fields)) {
      if (!visible(f)) continue;
      const cs = getComputedStyle(f);
      const border = parse(cs.borderBottomColor);
      if (!border || parseFloat(cs.borderBottomWidth) === 0) continue;
      const bg = background(f.parentElement);
      const own = parse(cs.backgroundColor);
      const inside = own && own[3] > 0 ? over(own, bg) : bg;
      const edge = over([border[0], border[1], border[2], border[3] * opacity(f)], bg);
      const r = Math.max(ratio(edge, bg), ratio(inside, bg));
      const label = (f as HTMLInputElement).placeholder || f.getAttribute('name') || '';
      if (r < 3) out.push({ target: name(f), text: `field edge${label ? ` (${label})` : ''}`, fg: hex(edge), bg: hex(bg), ratio: round(r), needed: 3 });
    }
    return out;
  });
}

const minsAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();
const todayMinsAgo = (m: number) => {
  const sinceMidnight = (Date.now() - new Date().setHours(0, 0, 0, 0)) / 60000;
  return minsAgo(Math.min(m, Math.max(0, sinceMidnight - 1)));
};
const ev = (id: string, kind: string, occurred_at: string, data: Row, ended_at: string | null = null): Row => ({
  id, user_id: 'e2e-user-1', baby_id: 'baby-1', kind, occurred_at, ended_at, data: JSON.stringify(data), created_at: occurred_at,
});
// Lou, 70 days old: something on every tab (feeds, a sleep, nappies,
// weights for the chart and list, one vaccine done and some due).
const baby = () => ({
  babies: [{ id: 'baby-1', user_id: 'e2e-user-1', name: 'Lou', birth_date: resolveTokens('{{day:-70}}'), sex: 'female', created_at: minsAgo(70 * 1440) }],
  life_events: [
    ev('f-1', 'feed', todayMinsAgo(125), { method: 'bottle', ml: 90, milk: 'formula' }),
    ev('f-2', 'feed', todayMinsAgo(300), { method: 'breast_l' }, todayMinsAgo(285)),
    ev('s-1', 'baby_sleep', todayMinsAgo(200), {}, todayMinsAgo(140)),
    ev('n-1', 'nappy', todayMinsAgo(30), { type: 'wet' }),
    ev('n-2', 'nappy', todayMinsAgo(90), { type: 'both' }),
    ev('g-1', 'baby_growth', minsAgo(56 * 1440), { weight_g: 3300, length_cm: 50, head_cm: 34.5 }),
    ev('g-2', 'baby_growth', minsAgo(2 * 1440), { weight_g: 5100, length_cm: 57, head_cm: 38, source: 'typed' }),
    ev('v-1', 'baby_vaccine', minsAgo(8 * 1440), { name: '6-in-1 vaccine, dose 1 of 3', dose: 'hexa-1' }),
  ],
});

test.beforeEach(({ browserName: _b }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone-390', 'contrast sweep runs at 390 px only');
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} colours`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      // At init time <html> may not exist yet: add the class as soon as it does.
      if (scheme === 'dark') await page.addInitScript(() => {
        const add = () => document.documentElement.classList.add('dark');
        if (document.documentElement) add();
        else new MutationObserver((_, o) => { if (document.documentElement) { add(); o.disconnect(); } }).observe(document, { childList: true });
      });
    });

    test('Home, Results, Visits, Ask AI and Me pass AA contrast', async ({ page, consoleErrors }) => {
      test.setTimeout(90_000);
      const api = await mockAccount(page, 'menstrual-cycle');
      const misses: Miss[] = [];
      for (const [path, where] of [
        ['/dashboard', 'Home'],
        ['/dashboard/medical-history', 'Results'],
        ['/dashboard/appointments', 'Visits'],
        ['/dashboard/settings', 'Me'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        misses.push(...await contrast(page, where));
      }
      await page.goto('/dashboard/ai-doctor');
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      misses.push(...await contrast(page, 'Ask AI'));
      await page.getByRole('textbox', { name: 'Your question' }).fill('Is this normal?');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByRole('button', { name: /Ask my doctor about this/ }).first()).toBeVisible();
      misses.push(...await contrast(page, 'Ask AI answer'));

      expect(misses).toEqual([]);
      expect(api.unhandled).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('Home with a baby and the six Baby tabs pass AA contrast', async ({ page, consoleErrors }) => {
      test.setTimeout(90_000);
      const api = await mockAccount(page, 'postpartum', { tables: baby() });
      const misses: Miss[] = [];
      await page.goto('/dashboard');
      await expect(page.getByTestId('baby-home-card')).toBeVisible();
      misses.push(...await contrast(page, 'Home (baby)'));
      for (const [tab, name] of [['feed', 'Feed'], ['sleep', 'Sleep'], ['nappy', 'Nappy'], ['stats', 'Stats'], ['growth', 'Growth'], ['vax', 'Vaccines']] as const) {
        await page.goto(`/dashboard/baby?tab=${tab}`);
        await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
        misses.push(...await contrast(page, `Baby ${name}`));
      }

      expect(misses).toEqual([]);
      expect(api.unhandled).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });
}
