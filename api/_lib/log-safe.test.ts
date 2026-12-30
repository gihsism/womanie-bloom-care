import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { anthropicErrorType, errSummary, maskLogText } from './log-safe';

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

  it('names a missing column, table or function (migrations are applied by hand)', () => {
    const pg = (code: string, message: string) => errSummary(Object.assign(new Error(message), { name: 'NeonDbError', code }));
    expect(pg('42703', 'column "last_day" does not exist')).toBe('NeonDbError code=42703 missing column=last_day');
    expect(pg('42703', 'column m.ends_on does not exist')).toBe('NeonDbError code=42703 missing column=m.ends_on');
    expect(pg('42P01', 'relation "ivf_plans" does not exist')).toBe('NeonDbError code=42P01 missing relation=ivf_plans');
    // Any other code: still nothing from the message.
    expect(pg('22P02', 'column "x" got "4,7 mmol/L"')).toBe('NeonDbError code=22P02');
  });

  it('keeps an HTTP status, not other numbers next to it', () => {
    expect(maskLogText('Handled HTTP 500: POST /api/db')).toBe('Handled HTTP 500: POST /api/db');
    expect(maskLogText('AI request failed: 529, TSH 120')).toBe('AI request failed: 529, TSH [n]');
    expect(maskLogText('HTTP 4.7 and HTTP 500.5')).toBe('HTTP [n] and HTTP [n]');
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

  it('masks decimals and short numbers too (a lab value, a dose)', () => {
    expect(maskLogText('TSH 4.7 mIU/L, ferritin 9, dose 0,5 mg')).toBe('TSH [n] mIU/L, ferritin [n], dose [n] mg');
    expect(errSummary(new Error('value 12.5 rejected'))).toBe('Error value [n] rejected');
  });

  it('masks storage and API keys and database connection strings', () => {
    const s = errSummary(new Error('token vercel_blob_rw_AbC_dEf123 bad, key sk-ant-xyz_9, url postgresql://owner:pw@ep-x.neon.tech/db'));
    expect(s).toBe('Error token [secret] bad, key [secret], url [url]');
  });

  it('an Anthropic error body is reduced to its error type', () => {
    expect(anthropicErrorType('{"type":"error","error":{"type":"invalid_request_error","message":"prompt mentions ferritin 9"}}')).toBe('invalid_request_error');
    expect(anthropicErrorType('<html>bad gateway</html>')).toBe('unparsed');
    expect(anthropicErrorType('{"error":{"type":"Has Spaces 4.7"}}')).toBe('unknown');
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

  // Every name a caught error is bound to in the file: `catch (x)`,
  // `.catch((x) =>`, `.catch(x =>`, `.catch(function (x)`.
  const caughtNames = (src: string) => new Set([
    ...[...src.matchAll(/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g)].map(m => m[1]),
    ...[...src.matchAll(/\.catch\(\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)\s*(?::[^)=]*)?\)?\s*=>/g)].map(m => m[1]),
  ]);
  // The full argument text of every console.* call (balanced parentheses,
  // across lines, string contents ignored).
  const consoleArgs = (src: string): string[] => {
    const out: string[] = [];
    for (const m of src.matchAll(/console\.(?:log|info|warn|error|debug)\(/g)) {
      let depth = 1; let i = m.index! + m[0].length; let quote: string | null = null; let args = '';
      for (; i < src.length && depth > 0; i++) {
        const c = src[i];
        if (quote) { if (c === '\\') { i++; continue; } if (c === quote) quote = null; args += ' '; continue; }
        if (c === "'" || c === '"' || c === '`') { quote = c; args += ' '; continue; }
        if (c === '(') depth++;
        if (c === ')') depth--;
        if (depth > 0) args += c;
      }
      out.push(args);
    }
    return out;
  };

  it('a caught error reaches console.* only through errSummary (or as its .name / code)', () => {
    const bad: string[] = [];
    for (const { f, src } of sources) {
      const names = caughtNames(src);
      if (names.size === 0) continue;
      for (const args of consoleArgs(src)) {
        // Allowed: errSummary(x), errorCode(x), pgField(x, 'code'), x.name, x?.name, `x instanceof Error`.
        const rest = args
          .replace(/\b(?:errSummary|errorCode)\(\s*[\w$]+\s*\)/g, ' ')
          .replace(/\bpgField\(\s*[\w$]+\s*,[^)]*\)/g, ' ')
          .replace(/\b[\w$]+\s*(?:as\s+Error\s*\)\s*)?\??\.name\b/g, ' ')
          .replace(/\b[\w$]+\s+instanceof\s+Error\b/g, ' ');
        for (const n of names) {
          if (new RegExp(`(^|[^\\w$.])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(rest)) bad.push(`${f}: console(${args.trim().slice(0, 90)}) uses ${n}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('the guard itself catches the patterns it is for', () => {
    const sample = `try { x() } catch (oops) {\n  console.error(\n    'failed:',\n    oops\n  );\n}\np.catch((e2) => console.warn(e2.message));`;
    const names = caughtNames(sample);
    expect([...names].sort()).toEqual(['e2', 'oops']);
    const flagged = consoleArgs(sample).filter(a => [...names].some(n => new RegExp(`(^|[^\\w$.])${n}(?![\\w$])`).test(a)));
    expect(flagged.length).toBe(2);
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
