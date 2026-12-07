import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { KNOWN_LAB_PANELS, isKnownPanelSlug, panelSlug } from './labPanels';

describe('labPanels', () => {
  it('lists exactly the panels the analysis prompt can produce', () => {
    const src = readFileSync(resolve(__dirname, '../../api/analyze-document.ts'), 'utf8');
    const m = src.match(/"panel":"([^"]+)"/);
    expect(m).not.toBeNull();
    expect(m![1].split('|')).toEqual([...KNOWN_LAB_PANELS]);
  });

  it('slugs panel names the way the links do', () => {
    expect(panelSlug('Vitamins & Minerals')).toBe('vitamins-and-minerals');
    expect(panelSlug('CBC')).toBe('cbc');
  });

  it('knows every analysis panel, plus panels found in her own data', () => {
    expect(isKnownPanelSlug('thyroid-panel')).toBe(true);
    expect(isKnownPanelSlug('vitamins-and-minerals')).toBe(true);
    expect(isKnownPanelSlug('other')).toBe(true);
    expect(isKnownPanelSlug('iron-studies')).toBe(false);
    expect(isKnownPanelSlug('iron-studies', ['Iron Studies'])).toBe(true);
  });

  it('treats a made-up or empty slug as not found', () => {
    expect(isKnownPanelSlug('nonexistent')).toBe(false);
    expect(isKnownPanelSlug('')).toBe(false);
    expect(isKnownPanelSlug(undefined)).toBe(false);
  });
});
