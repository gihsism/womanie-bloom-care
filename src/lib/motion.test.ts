import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prefersReducedMotion, scrollBehavior } from './motion';

function mockReduce(reduce: boolean) {
  vi.stubGlobal('window', {
    matchMedia: (q: string) => ({ matches: reduce && q.includes('reduce'), media: q }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('reduced motion', () => {
  it('scrolls smoothly normally and jumps when motion is reduced', () => {
    mockReduce(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(scrollBehavior()).toBe('smooth');
    mockReduce(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(scrollBehavior()).toBe('auto');
  });

  it('is false when matchMedia is missing or throws', () => {
    vi.stubGlobal('window', {});
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal('window', { matchMedia: () => { throw new Error('no'); } });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('the stylesheet switches CSS animations and transitions off for reduce', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toContain('animation-duration: 0.01ms !important');
    expect(block).toContain('animation-delay: 0ms !important');
    expect(block).toContain('transition-duration: 0.01ms !important');
  });

  it('no component scrolls with a hard-coded smooth behaviour', () => {
    const files = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const offenders = Object.entries(files)
      .filter(([p, src]) => !p.includes('.test.') && /behavior:\s*['"]smooth['"]/.test(src))
      .map(([p]) => p);
    expect(offenders).toEqual([]);
  });
});
