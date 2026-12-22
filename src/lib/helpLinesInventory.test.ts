// Inventory (cross-stage QA 2026-12-22, docs/qa-2026-12-22-cross-stage.md):
// every user-facing "144" in the app and the Ask AI prompt comes from a
// shared source. A component that writes its own "call 144" line fails here;
// add the line to one of SOURCES (and to the inventory doc) instead.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(__dirname, '../..');

/** The shared sources, with the number of "144" occurrences each holds today. */
const SOURCES: Record<string, number> = {
  'api/_lib/help-lines.ts': 19, // cross-stage lines, Ask AI rule, Home rows
  'src/lib/earlyPregnancyFlags.ts': 2, // late period, early pregnancy (QA 2026-12-22)
  'src/lib/ivfRedFlags.ts': 3, // IVF triage (QA 2026-12-22)
  'src/lib/firstPeriods.ts': 5, // first periods, young readers (QA 2026-12-22)
  'src/lib/postpartumRecovery.ts': 4, // recovery check-in tiers (QA 2026-12-21)
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'node_modules' || n === 'model' || n === 'fixtures' ? [] : files(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

/** Comments out, line numbers kept. */
function stripComments(s: string): string {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ''))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

// "144" as a number she is told to call: not part of a longer number, an
// identifier (With144, IVF_144_LINE) or a test id ("pregnancy-144"), and
// not a tel: link (the link is the tap-to-call form).
const NUM = /(?<![\d.\w-])144(?!\d|\.\d|\w|%)/g;
const NOT_A_LINE = [
  /tel:\+?144/,
  /\b(low|high|median|min|max)\s*:\s*144/, // reference-range data
  /\/call 144\/i|indexOf\('144'\)/, // With144's own lookup
];

function inventory(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of [...files(join(root, 'src')), ...files(join(root, 'api'))]) {
    const rel = relative(root, f);
    stripComments(readFileSync(f, 'utf8')).split('\n').forEach((line, i) => {
      for (const m of line.matchAll(NUM)) {
        const ctx = line.slice(Math.max(0, m.index! - 40), m.index! + 20);
        if (NOT_A_LINE.some(r => r.test(ctx))) continue;
        out.set(rel, [...(out.get(rel) ?? []), `${i + 1}: ${ctx.trim()}`]);
      }
    });
  }
  return out;
}

describe('every 144 line is pinned to a shared source', () => {
  const inv = inventory();
  it('no component, page, toast or prompt writes its own 144 line', () => {
    const strays = [...inv].filter(([f]) => !(f in SOURCES));
    expect(strays).toEqual([]);
  });
  it('each shared source holds the 144 lines the inventory doc lists', () => {
    const counts = Object.fromEntries(Object.keys(SOURCES).map(f => [f, inv.get(f)?.length ?? 0]));
    expect(counts).toEqual(SOURCES);
  });
  it('the chat prompt takes its emergency numbers from the shared source', () => {
    const p = readFileSync(join(root, 'api/_lib/research/chat-prompt.ts'), 'utf8');
    expect(p).toMatch(/\$\{CHAT_EMERGENCY_RULE\}/);
    expect(p).toMatch(/\$\{CHAT_YOUNG_HELP\}/);
  });
});
