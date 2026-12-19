import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// After menopause, the stage page shows three "Priority focus" tiles,
// each rendered as `${label} Health`. "Bones Health" was a typo on screen.
const src = readFileSync(resolve(__dirname, './MenopauseDashboard.tsx'), 'utf8');

describe('post-menopause priority tiles', () => {
  it('read "Bone Health", "Heart Health", "Brain Health"', () => {
    expect(src).toContain('{p.label} Health</p>');
    const labels = [...src.matchAll(/\{ icon: \w+, label: '(\w+)', emoji/g)].map((m) => m[1]);
    expect(labels).toEqual(['Bone', 'Heart', 'Brain']);
  });
});
