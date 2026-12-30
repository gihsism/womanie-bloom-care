import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PRIVACY_TABLES } from './privacy-data-map';

// Data-subject-rights guard. A new table that holds data about a person
// (a user / patient / doctor id, or an email) must be covered by BOTH
// "Download my data" (me/export.ts) and "Delete my account"
// (me/delete-account.ts), or listed in api/_lib/privacy-data-map.ts with
// the reason it is not. This test scans db/migrations, so adding
// `CREATE TABLE foo (user_id TEXT ...)` without wiring it fails here.

const root = new URL('../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');

// Columns that make a row "about a person".
const PERSON_COLUMN = /^\s*(user_id|patient_id|doctor_id|[a-z_]+_user_id|[a-z_]*email|created_by|uploaded_by_doctor_id)\s+TEXT/im;

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, '');
}

/** Tables created or altered by the migrations that carry a person column. */
function personalTablesFromMigrations(): Map<string, string> {
  const found = new Map<string, string>();
  for (const f of readdirSync(new URL('db/migrations/', root)).filter(n => n.endsWith('.sql'))) {
    const sql = stripComments(read(`db/migrations/${f}`));
    for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)\s*\(([\s\S]*?)\n\);/gi)) {
      if (m[2].split('\n').some(line => PERSON_COLUMN.test(line))) found.set(m[1], f);
    }
    for (const m of sql.matchAll(/ALTER TABLE ([a-z_]+)([\s\S]*?);/gi)) {
      const cols = [...m[2].matchAll(/ADD COLUMN IF NOT EXISTS ([a-z_]+\s+TEXT)/gi)].map(c => c[1]);
      if (cols.some(c => PERSON_COLUMN.test(c))) found.set(m[1], f);
    }
  }
  return found;
}

function ownerMapTables(): string[] {
  const src = read('api/_routes/db.ts');
  const start = src.indexOf('const OWNER_COLUMN');
  const block = src.slice(start, src.indexOf('};', start));
  return [...block.matchAll(/^\s+([a-z_]+):/gm)].map(m => m[1]);
}

describe('privacy coverage: export + deletion cover every personal table', () => {
  const migrations = personalTablesFromMigrations();

  it('the migration scan finds the known personal tables (scanner sanity)', () => {
    for (const t of ['chat_messages', 'visit_questions', 'push_subscriptions', 'push_sent_log', 'birth_plans', 'admin_audit_log', 'doctor_invites', 'chart_access_log', 'health_documents', 'consent_log']) {
      expect(migrations.has(t), t).toBe(true);
    }
    // rate_limit_counters only holds hashes: correctly not "personal" by column.
    expect(migrations.has('rate_limit_counters')).toBe(false);
  });

  it('every personal table from the migrations and /api/db is in privacy-data-map.ts', () => {
    const missing = [...new Set([...migrations.keys(), ...ownerMapTables()])].filter(t => !(t in PRIVACY_TABLES));
    expect(missing, 'add these tables to api/_lib/privacy-data-map.ts, me/export.ts and me/delete-account.ts').toEqual([]);
  });

  it('export.ts reads every table marked export: rows', () => {
    const src = read('api/_routes/me/export.ts');
    const missing = Object.entries(PRIVACY_TABLES)
      .filter(([, r]) => r.export === 'rows')
      .filter(([t]) => !new RegExp(`FROM ${t}\\b`).test(src))
      .map(([t]) => t);
    expect(missing).toEqual([]);
  });

  it('delete-account.ts deletes or pseudonymises every table as declared', () => {
    const src = read('api/_routes/me/delete-account.ts');
    const wrong = Object.entries(PRIVACY_TABLES).filter(([t, r]) => {
      if (r.erase === 'delete') return !new RegExp(`DELETE FROM ${t}\\b`).test(src);
      if (r.erase === 'pseudonymise') return !new RegExp(`UPDATE ${t}\\b`).test(src) || new RegExp(`DELETE FROM ${t}\\b`).test(src);
      return false;
    }).map(([t]) => t);
    expect(wrong).toEqual([]);
  });

  it('every exception (excluded / pseudonymised / view) states why', () => {
    const silent = Object.entries(PRIVACY_TABLES)
      .filter(([, r]) => r.export === 'excluded' || r.erase !== 'delete')
      .filter(([, r]) => !r.why || r.why.length < 15)
      .map(([t]) => t);
    expect(silent).toEqual([]);
  });

  // The oldest tables (profiles, period_tracking, appointments, ...) were
  // created before db/migrations existed, so the migration scan cannot see
  // them. This scans the CODE instead: every table any server route reads
  // or writes with SQL, and every table the app reaches through /api/db,
  // must be in privacy-data-map.ts (and so, by the tests above, in export
  // and deletion). A table that no code touches cannot hold her data.
  it('every table the code reads or writes is in privacy-data-map.ts', () => {
    const files = (dir: string): string[] => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(e => {
      const p = `${dir}${e.name}`;
      if (e.isDirectory()) return e.name === 'node_modules' ? [] : files(`${p}/`);
      return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
    });
    const sqlTables = new Set<string>();
    for (const f of files('api/')) {
      // Only SQL inside string / template literals, not prose in comments.
      const src = read(f).replace(/^\s*\/\/[^\n]*/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const lit of src.matchAll(/`[^`]*`|'[^'\n]*'|"[^"\n]*"/g)) {
        // Names a query defines itself (WITH claim AS (...)) are not tables.
        const cte = new Set([...lit[0].matchAll(/\b([a-z_]+)\s+AS\s*(?:MATERIALIZED\s*)?\(/gi)].map(m => m[1]));
        for (const m of lit[0].matchAll(/\b(?:FROM|INTO|UPDATE|JOIN)\s+([a-z_]+)\b/g)) {
          if (!cte.has(m[1])) sqlTables.add(m[1]);
        }
      }
    }
    const appTables = new Set<string>();
    for (const f of files('src/')) {
      for (const m of read(f).matchAll(/\.from\(\s*['"]([a-z_]+)['"]\s*\)/g)) appTables.add(m[1]);
    }
    // SQL words and functions the pattern also catches; none is a table.
    const NOT_TABLES = new Set(['unnest', 'jsonb_array_elements', 'jsonb_each', 'generate_series', 'set', 'select']);
    const all = [...sqlTables, ...appTables].filter(t => !NOT_TABLES.has(t));
    // Scanner sanity: base-schema tables that no migration creates are found.
    for (const t of ['profiles', 'period_tracking', 'appointments', 'auth_users', 'medications']) {
      expect(all, t).toContain(t);
    }
    const missing = [...new Set(all)].filter(t => !(t in PRIVACY_TABLES)).sort();
    expect(missing, 'tables used in code but not in api/_lib/privacy-data-map.ts').toEqual([]);
  });

  it('docs/privacy-data-map.md mentions every table', () => {
    const doc = read('docs/privacy-data-map.md');
    const missing = Object.keys(PRIVACY_TABLES).filter(t => !doc.includes(t));
    expect(missing).toEqual([]);
  });

  // db/migrations/032 (written, NOT applied) adds ON DELETE CASCADE keys to
  // auth_users. A cascade on a table deletion deliberately keeps would erase
  // what must be kept, so every table it touches must be erase: 'delete'.
  it('032 owner foreign keys only cascade into tables that deletion empties anyway', () => {
    const sql = stripComments(read('db/migrations/032_owner_foreign_keys.sql'));
    const tables = [...sql.matchAll(/ALTER TABLE ([a-z_]+) ADD CONSTRAINT/g)].map(m => m[1]);
    expect(tables.length).toBeGreaterThan(20);
    const wrong = tables.filter(t => PRIVACY_TABLES[t]?.erase !== 'delete');
    expect(wrong).toEqual([]);
    expect(sql).not.toMatch(/uploaded_by_doctor_id|admin_audit_log/);
  });
});
