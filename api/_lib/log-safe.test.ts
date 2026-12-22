import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { errSummary } from './log-safe';

describe('errSummary: an error, without her data', () => {
  it('a Postgres error keeps the SQLSTATE and names, drops the echoed values', () => {
    const pg = Object.assign(new Error('invalid input syntax for type numeric: "4,7 mmol/L"'), {
      name: 'NeonDbError', code: '22P02', detail: 'Key (user_id, signal_date)=(user_A, 2026-12-01) already exists.',
      constraint: 'daily_health_signals_user_day', table: 'daily_health_signals',
    });
    const s = errSummary(pg);
    expect(s).toBe('NeonDbError code=22P02 constraint=daily_health_signals_user_day table=daily_health_signals');
    expect(s).not.toMatch(/4,7|user_A|2026/);
  });

  it('a JSON.parse failure never quotes the text it failed on', () => {
    let err: unknown;
    try { JSON.parse('Hemoglobin 9.1 g/dL, ferritin low'); } catch (e) { err = e; }
    expect(errSummary(err)).toBe('SyntaxError');
  });

  it('other errors keep a short message with emails, URLs and long numbers masked', () => {
    const s = errSummary(new Error('fetch https://abc.public.blob.vercel-storage.com/user_A/scan.pdf for her@example.com, id 7712345 failed'));
    expect(s).not.toMatch(/blob\.vercel|her@example|7712345/);
    expect(s).toContain('[url]');
    expect(s).toContain('[email]');
    expect(errSummary(new Error('x'.repeat(500))).length).toBeLessThan(200);
  });

  it('handles non-errors', () => {
    expect(errSummary(undefined)).toBe('undefined');
    expect(errSummary('to her@example.com')).toBe('to [email]');
    expect(errSummary(42)).toBe('number');
  });
});

// Static guard over the server code: an error object or a model reply never
// goes to a log line unfiltered.
describe('server logs: no raw error objects, no health text', () => {
  const root = new URL('../', import.meta.url);
  const files = (dir: string): string[] => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(e => {
    const p = `${dir}${e.name}`;
    if (e.isDirectory()) return files(`${p}/`);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [p] : [];
  });
  const sources = [...files('./'), ...files('_lib/'), ...files('_routes/'), ...files('summary/')]
    .filter((f, i, all) => all.indexOf(f) === i)
    .map(f => ({ f, src: readFileSync(new URL(f, root), 'utf8') }));

  it('console.error / warn never receive a bare caught error (use errSummary)', () => {
    const bad: string[] = [];
    for (const { f, src } of sources) {
      for (const m of src.matchAll(/console\.(?:error|warn|log)\(([^;]*)\);/g)) {
        const args = m[1];
        // last argument is a bare identifier that names an error
        if (/,\s*[a-zA-Z]*(?:^e|err|Err|error|Error)\s*$/.test(args) || /,\s*e\s*$/.test(args)) bad.push(`${f}: ${m[0].slice(0, 100)}`);
        if (/as Error\)\?\.message/.test(args)) bad.push(`${f}: ${m[0].slice(0, 100)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('no log line carries a slice of a model reply, a chat or a document', () => {
    const bad: string[] = [];
    for (const { f, src } of sources) {
      for (const m of src.matchAll(/(?:console\.(?:error|warn|log|info)|logStage)\(([^;]*)\);/g)) {
        if (/\b(aiContent|answerText|content|text|summary|responseText|userTurnContent)\.slice\(/.test(m[1])) bad.push(`${f}: ${m[0].slice(0, 100)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
