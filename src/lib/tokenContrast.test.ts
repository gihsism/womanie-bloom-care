// Accessibility pass on the everyday screens, 2026-12-22: the general design
// tokens in src/index.css meet WCAG AA in light and dark mode, the same way
// safetyContrast.test.ts checks the safety cards. Text pairs need 4.5:1;
// focus rings and field outlines (non-text, WCAG 1.4.11) need 3:1.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
const over = (fg: RGB, bg: RGB, alpha: number): RGB => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB;
const lum = (c: RGB) => {
  const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const light = block(':root');
const dark = block('.dark');
const WHITE: RGB = [255, 255, 255];

describe.each([['light', light], ['dark', dark]] as const)('%s mode: text tokens >= 4.5:1', (_mode, t) => {
  const pairs: Array<[string, string]> = [
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    // Highlighted menu / select option, today in the date picker.
    ['accent-foreground', 'accent'],
    ['purple-foreground', 'purple'],
    ['turquoise-foreground', 'turquoise'],
    ['muted-foreground', 'muted'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'card'],
    ['muted-foreground', 'popover'],
    ['destructive-foreground', 'destructive'],
    ['destructive', 'card'],
    ['destructive', 'background'],
    ['primary', 'background'],
    ['primary', 'card'],
    ['sidebar-foreground', 'sidebar-background'],
    ['sidebar-primary-foreground', 'sidebar-primary'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
  ];
  it.each(pairs)('%s on %s', (fg, bg) => {
    expect(t[fg], fg).toBeDefined();
    expect(t[bg], bg).toBeDefined();
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });

  const blends: Array<[string, RGB, RGB]> = [
    // Default button: text-background on bg-foreground; outline / ghost hover.
    ['default button text', t.background, t.foreground],
    ['ghost button hover (foreground on foreground/5 over the card)', t.foreground, over(t.foreground, t.card, 0.05)],
    // Chat: her own message, and the answer bubble (bg-muted).
    ['her chat message', t['primary-foreground'], t.primary],
    ['answer bubble text', t.foreground, t.muted],
    // Calendar: predicted period (bg-primary/15) and fertile (bg-accent/50) days carry foreground numbers.
    ['predicted period day number', t.foreground, over(t.primary, t.card, 0.15)],
    ['fertile day number', t.foreground, over(t.accent, t.card, 0.5)],
    ['ovulation day number', t['secondary-foreground'], t.secondary],
  ];
  it.each(blends)('%s', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe.each([['light', light], ['dark', dark]] as const)('%s mode: focus ring and field outlines >= 3:1', (_mode, t) => {
  it.each([
    ['ring on the wall', t.ring, t.background],
    ['ring on a card', t.ring, t.card],
    ['ring on a popover', t.ring, t.popover],
    ['field outline (input) on a card', t.input, t.card],
    ['field outline (input) on the wall', t.input, t.background],
  ] as Array<[string, RGB, RGB]>)('%s', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});

// Open design question (A11Y 2026-12-22): the selected chips in the daily
// log (border-primary bg-primary/10 text-primary, ~20 places) are 4.41:1 in
// light mode, just under 4.5. Darkening --primary from 46% to 44% lightness
// gives 4.72:1 but shifts the brand raspberry everywhere, so it is left to
// a design call. This pins today's value so it cannot get worse.
describe('selected chip text (primary on primary/10)', () => {
  it('dark mode passes AA', () => {
    expect(ratio(dark.primary, over(dark.primary, dark.card, 0.1))).toBeGreaterThanOrEqual(4.5);
  });
  it('light mode is 4.41:1, not lower (design decision pending)', () => {
    expect(ratio(light.primary, over(light.primary, light.card, 0.1))).toBeGreaterThan(4.4);
  });
});

describe('why the light accent text changed', () => {
  it('white on the soft raspberry was below AA; ink passes', () => {
    expect(ratio(WHITE, light.accent)).toBeLessThan(4.5);
    expect(ratio(light['accent-foreground'], light.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('index.css draws a focus ring for elements without their own', () => {
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid hsl\(var\(--ring\)\);/);
  });
});
