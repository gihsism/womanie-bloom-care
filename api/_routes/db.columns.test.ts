// /api/db returns only the readable columns of each table
// (api/_lib/db-columns.ts). Mock DB only: nothing here touches a database.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler, { OWNER_COLUMN } from './db';
import { getAuthUser } from '../_lib/auth.js';
import { READABLE_COLUMNS } from '../_lib/db-columns.js';

const USER = { id: 'user_abc', email: 'a@b.test', sessionId: 's1' };

function mockRes() {
  let status = 200;
  const r: { _status: number; _body: unknown } & Partial<VercelResponse> = {
    _status: 200, _body: null,
    setHeader: vi.fn() as VercelResponse['setHeader'],
    end: vi.fn() as VercelResponse['end'],
  };
  r.status = (c: number) => { status = c; r._status = c; return r as unknown as VercelResponse; };
  r.json = (d: unknown) => { r._body = d; r._status = status; return r as unknown as VercelResponse; };
  return r as typeof r & VercelResponse;
}
const req = (body: unknown) =>
  ({ method: 'POST', headers: { cookie: 'womanie_session=fake', 'x-womanie-client': 'merge-1' }, body }) as unknown as VercelRequest;
const rowsOf = (res: { _body: unknown }) => (res._body as { rows: Record<string, unknown>[] }).rows;

// Every column the repo's schema history gives each table: the Supabase
// migrations and types.ts (removed in d8ed8d30) plus db/migrations/*.sql
// (and scripts/rotate-public-blobs.mjs for file_path_public_legacy).
const FULL_SCHEMA: Record<string, string[]> = {
  health_documents: ['id', 'user_id', 'file_name', 'file_path', 'file_size', 'mime_type', 'document_type', 'notes', 'uploaded_at', 'created_at', 'ai_summary', 'ai_suggested_name', 'ai_suggested_category', 'uploaded_by_doctor_id', 'file_path_public_legacy'],
  medical_extracted_data: ['id', 'user_id', 'document_id', 'data_type', 'title', 'value', 'unit', 'reference_range', 'status', 'date_recorded', 'notes', 'raw_data', 'created_at', 'analysis_id'],
  current_extracted_data: ['id', 'user_id', 'document_id', 'data_type', 'title', 'value', 'unit', 'reference_range', 'status', 'date_recorded', 'notes', 'raw_data', 'created_at', 'analysis_id'],
  daily_health_signals: ['id', 'user_id', 'signal_date', 'mood', 'symptoms', 'discharge', 'notes', 'intercourse', 'created_at', 'updated_at'],
  period_tracking: ['id', 'user_id', 'period_start_date', 'period_end_date', 'cycle_length', 'created_at', 'updated_at'],
  ivf_events: ['id', 'user_id', 'title', 'description', 'event_type', 'event_date', 'event_time', 'is_completed', 'remind_before_minutes', 'created_at', 'updated_at'],
  life_events: ['id', 'user_id', 'baby_id', 'kind', 'occurred_at', 'ended_at', 'data', 'created_at'],
  medications: ['id', 'user_id', 'name', 'dose', 'times_per_day', 'reminder_times', 'stage', 'notes', 'active', 'started_on', 'stopped_on', 'ends_on', 'pack_size', 'pack_started_on', 'cycle_day_from', 'cycle_day_to', 'created_at', 'updated_at'],
  babies: ['id', 'user_id', 'name', 'birth_date', 'sex', 'created_at', 'updated_at'],
  birth_records: ['id', 'user_id', 'baby_id', 'labour_started_at', 'birth_at', 'place', 'delivery_type', 'pain_relief', 'birth_weight_g', 'birth_length_cm', 'apgar_1', 'apgar_5', 'complications', 'notes', 'document_ids', 'created_at', 'updated_at'],
  user_app_data: ['id', 'user_id', 'key', 'value', 'created_at', 'updated_at'],
  visit_questions: ['id', 'user_id', 'appointment_id', 'questions', 'created_at', 'updated_at'],
  birth_plans: ['id', 'user_id', 'plan', 'shared_with_doctor', 'created_at', 'updated_at'],
  ivf_plans: ['id', 'user_id', 'plan', 'trigger_at', 'trigger_timezone', 'created_at', 'updated_at'],
  patient_access_codes: ['id', 'patient_id', 'code', 'expires_at', 'is_used', 'created_at'],
  user_roles: ['id', 'user_id', 'role', 'created_at'],
  document_analyses: ['id', 'document_id', 'user_id', 'model', 'name', 'category', 'summary', 'is_current', 'created_at'],
  profiles: ['id', 'full_name', 'life_stage', 'pregnancy_due_date', 'ivf_start_date', 'ivf_phase', 'ttc_start_date', 'created_at', 'updated_at'],
  doctor_profiles: ['id', 'user_id', 'full_name', 'title', 'specialty', 'specialties', 'bio', 'years_experience', 'languages', 'credentials', 'avatar_url', 'practice_address', 'is_verified', 'verification_status', 'verification_note', 'verified_at', 'verified_by', 'license_number', 'rating', 'review_count', 'submitted_at', 'is_test_only', 'created_at', 'updated_at'],
  doctor_schedule: ['id', 'doctor_id', 'day_of_week', 'start_time', 'end_time', 'is_active', 'created_at'],
  doctor_notes: ['id', 'doctor_id', 'patient_id', 'title', 'content', 'note_type', 'is_visible_to_patient', 'created_at', 'updated_at'],
  consultation_settings: ['id', 'doctor_id', 'consultation_price', 'consultation_duration', 'currency', 'is_available', 'video_enabled', 'stripe_account_id', 'created_at', 'updated_at'],
  appointments: ['id', 'patient_id', 'doctor_id', 'scheduled_at', 'duration', 'consultation_type', 'status', 'notes', 'meeting_url', 'payment_intent_id', 'payment_status', 'created_at', 'updated_at'],
  doctor_patient_connections: ['id', 'patient_id', 'doctor_id', 'status', 'connection_type', 'approved_at', 'created_at'],
};

// What each table keeps on the server. Changing a list here is a decision:
// say why in api/_lib/db-columns.ts and docs/api-db-access.md.
const HIDDEN: Record<string, string[]> = {
  health_documents: ['file_path', 'file_path_public_legacy', 'uploaded_by_doctor_id'],
  medical_extracted_data: ['analysis_id'],
  current_extracted_data: ['analysis_id'],
  ivf_plans: ['trigger_at', 'trigger_timezone'],
  document_analyses: ['model'],
  doctor_profiles: ['is_test_only', 'license_number', 'verified_at', 'verified_by'],
  consultation_settings: ['stripe_account_id'],
  appointments: ['meeting_url', 'payment_intent_id', 'payment_status'],
};

const OWNER: Record<string, string> = { patient_access_codes: 'patient_id', profiles: 'id', doctor_schedule: 'doctor_id', doctor_notes: 'doctor_id', consultation_settings: 'doctor_id', appointments: 'doctor_id', doctor_patient_connections: 'doctor_id' };
const ownerOf = (t: string) => OWNER[t] ?? 'user_id';

function fullRow(table: string): Record<string, unknown> {
  const row: Record<string, unknown> = Object.fromEntries(FULL_SCHEMA[table].map(c => [c, `v:${c}`]));
  row[ownerOf(table)] = USER.id;
  // A column the repo does not know about (added in the console, say).
  row.zz_column_not_in_repo = 'secret';
  return row;
}

describe('/api/db column allow-lists: coverage', () => {
  it('every table /api/db allows has a readable-column list, and no list is orphaned', () => {
    expect(Object.keys(READABLE_COLUMNS).sort()).toEqual(Object.keys(OWNER_COLUMN).sort());
    expect(Object.keys(FULL_SCHEMA).sort()).toEqual(Object.keys(OWNER_COLUMN).sort());
  });

  it('every readable column is a real column of its table (no typos), apart from the shared timestamps', () => {
    for (const [table, cols] of Object.entries(READABLE_COLUMNS)) {
      const extra = [...cols].filter(c => !FULL_SCHEMA[table].includes(c) && c !== 'created_at' && c !== 'updated_at');
      expect(extra, table).toEqual([]);
    }
  });

  it('the owner column(s) of every table stay readable', () => {
    for (const [table, o] of Object.entries(OWNER_COLUMN)) {
      for (const c of Array.isArray(o) ? o : [o]) expect(READABLE_COLUMNS[table].has(c), `${table}.${c}`).toBe(true);
    }
  });
});

describe('/api/db column allow-lists: select * shape per table', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
  });

  for (const table of Object.keys(FULL_SCHEMA)) {
    it(`${table}: select * returns exactly the allowed keys`, async () => {
      query.mockResolvedValueOnce([fullRow(table)]);
      const res = mockRes();
      await handler(req({ table, operation: 'select' }), res);
      expect(res._status).toBe(200);
      const keys = Object.keys(rowsOf(res)[0]).sort();
      const expected = FULL_SCHEMA[table].filter(c => READABLE_COLUMNS[table].has(c)).sort();
      expect(keys).toEqual(expected);
      expect(FULL_SCHEMA[table].filter(c => !keys.includes(c)).sort()).toEqual((HIDDEN[table] ?? []).slice().sort());
      expect(JSON.stringify(res._body)).not.toContain('zz_column_not_in_repo');
    });
  }

  it('an explicit select of a hidden column comes back without it', async () => {
    query.mockResolvedValueOnce([{ id: 'a1', payment_intent_id: 'pi_123' }]);
    const res = mockRes();
    await handler(req({ table: 'appointments', operation: 'select', selectColumns: 'id, payment_intent_id' }), res);
    expect(res._status).toBe(200);
    expect(rowsOf(res)).toEqual([{ id: 'a1' }]);
  });

  it('write RETURNING rows are shaped the same way (insert, update, upsert, delete)', async () => {
    const bodies = [
      { table: 'medications', operation: 'insert', insertData: { name: 'Iron' } },
      { table: 'doctor_profiles', operation: 'update', updateData: { bio: 'x' }, filters: [['user_id', 'eq', USER.id]] },
      { table: 'consultation_settings', operation: 'upsert', upsertData: { is_available: true }, upsertOptions: { onConflict: 'doctor_id' } },
      { table: 'health_documents', operation: 'delete', filters: [['id', 'eq', 'd1']] },
    ];
    for (const body of bodies) {
      query.mockReset();
      // Role / lock checks first answer as an active doctor, then the write.
      query.mockImplementation(async (sql: string) =>
        /FROM user_roles/.test(sql) ? [{ '?column?': 1 }] : /verification_status IN/.test(sql) ? [] : [fullRow(body.table)]);
      const res = mockRes();
      await handler(req(body), res);
      expect(res._status, body.table).toBe(200);
      const keys = Object.keys(rowsOf(res)[0]);
      expect(keys.every(k => READABLE_COLUMNS[body.table].has(k)), body.table).toBe(true);
      for (const h of HIDDEN[body.table] ?? []) expect(keys, `${body.table}.${h}`).not.toContain(h);
    }
  });

  it('a read cannot filter or sort on a column it could not read back', async () => {
    query.mockResolvedValue([]);
    for (const body of [
      { table: 'health_documents', operation: 'select', filters: [['file_path', 'gte', 'https://a']] },
      { table: 'appointments', operation: 'select', filters: [['payment_intent_id', 'eq', 'pi_1']] },
      { table: 'doctor_profiles', operation: 'select', orderBy: { column: 'license_number', ascending: true } },
      { table: 'medications', operation: 'select', filters: [['zz_column_not_in_repo', 'eq', 'x']] },
    ]) {
      const res = mockRes();
      await handler(req(body), res);
      expect(res._status, JSON.stringify(body)).toBe(400);
    }
    expect(query).not.toHaveBeenCalled();
  });
});

// What the app itself asks /api/db for must stay readable, or a screen
// would lose data. Scans src/ the way docs/api-db-access.md was built.
describe('/api/db column allow-lists: everything src/ reads is allowed', () => {
  const SRC = join(__dirname, '..', '..', 'src');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n)) files.push(p);
    }
  };
  walk(SRC);

  type Use = { table: string; file: string; kind: string; column: string };
  const uses: Use[] = [];
  for (const file of files) {
    const s = readFileSync(file, 'utf8');
    for (const m of s.matchAll(/\.from\(\s*'([a-z_]+)'\s*\)/g)) {
      let chunk = s.slice(m.index! + m[0].length, m.index! + m[0].length + 700);
      const cut = chunk.search(/\.from\(|;\s*\n/);
      if (cut >= 0) chunk = chunk.slice(0, cut);
      const isWrite = /\.(insert|upsert|update|delete)\(/.test(chunk);
      for (const sm of chunk.matchAll(/\.select\(\s*'([^']*)'/g)) {
        for (const c of sm[1].split(',').map(x => x.trim()).filter(x => x && x !== '*')) uses.push({ table: m[1], file, kind: 'select', column: c });
      }
      if (!isWrite) {
        for (const fm of chunk.matchAll(/\.(eq|neq|gt|gte|lt|lte|in|order)\(\s*'([a-z_]+)'/g)) uses.push({ table: m[1], file, kind: fm[1], column: fm[2] });
      }
    }
  }

  it('finds the app\'s reads (sanity: the scan is not empty)', () => {
    expect(uses.length).toBeGreaterThan(100);
    expect(new Set(uses.map(u => u.table)).size).toBeGreaterThan(15);
  });

  it('every column src/ selects, filters or sorts on is readable', () => {
    const bad = uses
      .filter(u => !READABLE_COLUMNS[u.table]?.has(u.column))
      .map(u => `${u.file.slice(SRC.length + 1)}: ${u.table}.${u.column} (${u.kind})`);
    expect(bad).toEqual([]);
  });
});
