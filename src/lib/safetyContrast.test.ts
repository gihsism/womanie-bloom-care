// Accessibility pass 2026-12-22: the warning text and badges on the safety
// cards (red-flag cards, the recovery check-in banner, the lochia callout,
// the emergency numbers block) meet WCAG AA (4.5:1 for normal text), in
// light and dark mode, computed from the design tokens in src/index.css and
// the Tailwind colours the cards use. Translucent backgrounds (bg-x/10) are
// blended over the card colour, as the browser draws them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import colors from 'tailwindcss/colors';

type RGB = [number, number, number];

const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
const block = (selector: string): Record<string, RGB> => {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, RGB> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%;/g)) out[m[1]] = hsl(+m[2], +m[3], +m[4]);
  return out;
};
function hsl(h: number, s: number, l: number): RGB {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const hex = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
const over = (fg: RGB, bg: RGB, alpha: number): RGB => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const light = block(':root');
const dark = block('.dark');
const tw = (name: keyof typeof colors, shade: string): RGB => hex((colors[name] as Record<string, string>)[shade]);
const AA = 4.5;

describe('design tokens parsed', () => {
  it('reads the light and dark tokens the cards use', () => {
    for (const t of [light, dark]) for (const k of ['card', 'background', 'foreground', 'muted', 'muted-foreground', 'primary', 'secondary', 'accent', 'destructive', 'destructive-foreground']) expect(t[k], k).toBeDefined();
  });
});

describe.each([['light', light], ['dark', dark]] as const)('%s mode: warning text on the safety cards >= 4.5:1', (_mode, t) => {
  const card = t.card;
  const cases: Array<[string, RGB, RGB]> = [
    ['muted text on a card', t['muted-foreground'], card],
    ['muted text on the page', t['muted-foreground'], t.background],
    ['muted text on bg-muted/40 (two-week-wait note, recovery "mention" box)', t['muted-foreground'], over(t.muted, card, 0.4)],
    ['text-destructive on its alert badge (bg-destructive/10)', t.destructive, over(t.destructive, card, 0.1)],
    ['text-destructive on its watch badge (bg-destructive/5)', t.destructive, over(t.destructive, card, 0.05)],
    ['attention banner text (foreground/80 on bg-destructive/5)', over(t.foreground, over(t.destructive, card, 0.05), 0.8), over(t.destructive, card, 0.05)],
    ['destructive button text', t['destructive-foreground'], t.destructive],
    ['primary links on a card', t.primary, card],
    // Emergency numbers block: bg-gradient from primary/10 via secondary/10 to accent/10.
    ['emergency block, primary end', t['muted-foreground'], over(t.primary, card, 0.1)],
    ['emergency block, middle', t['muted-foreground'], over(t.secondary, card, 0.1)],
    ['emergency block, accent end', t['muted-foreground'], over(t.accent, card, 0.1)],
  ];
  it.each(cases)('%s', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(AA);
  });
});

describe('Tailwind colours on the postpartum warning surfaces >= 4.5:1', () => {
  const recoveryLight = tw('red', '50');
  const recoveryDark = over(tw('red', '950'), dark.card, 0.3);
  const lochiaLight = over(tw('red', '50'), light.card, 0.4);
  const lochiaDark = over(tw('red', '900'), dark.card, 0.1);
  const cases: Array<[string, RGB, RGB]> = [
    ['recovery banner headline, light (red-800 on red-50)', tw('red', '800'), recoveryLight],
    ['recovery banner list, light (red-900/90)', over(tw('red', '900'), recoveryLight, 0.9), recoveryLight],
    ['recovery banner why line, light (red-900/80)', over(tw('red', '900'), recoveryLight, 0.8), recoveryLight],
    ['recovery banner headline, dark (red-200 on red-950/30)', tw('red', '200'), recoveryDark],
    ['recovery banner why line, dark (red-100/80)', over(tw('red', '100'), recoveryDark, 0.8), recoveryDark],
    ['lochia callout, light (muted text on red-50/40)', light['muted-foreground'], lochiaLight],
    ['lochia callout "not normal", light (red-700)', tw('red', '700'), lochiaLight],
    ['lochia callout, dark (muted text on red-900/10)', dark['muted-foreground'], lochiaDark],
    ['lochia callout "not normal", dark (red-300)', tw('red', '300'), lochiaDark],
    ['mood card help lines, light (red-800 on primary/5)', tw('red', '800'), over(light.primary, light.card, 0.05)],
    ['mood card help lines, dark (red-200 on primary/5)', tw('red', '200'), over(dark.primary, dark.card, 0.05)],
    // Was orange-600 (3.3:1 on the light card): "worse" in the recovery trend.
    ['recovery trend "worse", light (orange-700)', tw('orange', '700'), light.card],
    ['recovery trend "worse", dark (orange-400)', tw('orange', '400'), dark.card],
  ];
  it.each(cases)('%s', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(AA);
  });

  it('the components still use the colours checked above', () => {
    const src = (p: string) => readFileSync(resolve(__dirname, p), 'utf8');
    const recovery = src('../components/dashboard/PostpartumRecoveryCheckin.tsx');
    expect(recovery).toContain('bg-red-50 dark:border-red-900/60 dark:bg-red-950/30');
    expect(recovery).toContain('text-red-800 dark:text-red-200');
    expect(recovery).toContain('text-red-900/90 dark:text-red-100/90');
    expect(recovery).toContain('text-red-900/80 dark:text-red-100/80');
    const page = src('../components/dashboard/PostpartumDashboard.tsx');
    expect(page).toContain('bg-red-50/40 dark:bg-red-900/10');
    expect(page).toContain('text-red-700 dark:text-red-300');
    expect(page).toContain('font-medium text-red-800 dark:text-red-200');
  });

  it('the recovery trend uses orange-700, not orange-600, for "worse"', () => {
    const src = readFileSync(resolve(__dirname, '../components/dashboard/PostpartumRecoveryCheckin.tsx'), 'utf8');
    expect(src).toMatch(/text-orange-700 dark:text-orange-400">.*worse/);
    expect(ratio(tw('orange', '600'), light.card)).toBeLessThan(AA); // why it changed
  });
});
