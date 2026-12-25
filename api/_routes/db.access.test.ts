// Who can reach which rows through /api/db, per role (patient, doctor,
// admin). The database is an in-memory fake that runs the WHERE clause the
// handler builds, so these tests check the rows that come back, not just the
// SQL text. Made-up and other people's ids throughout; no real DB.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('../_lib/doctor-notify.js', () => ({ notifyDoctorOfBooking: vi.fn() }));

import handler from './db';
import { getAuthUser } from '../_lib/auth.js';

type Row = Record<string, unknown>;

// Alice approved Dr One. Bob booked Dr One but has not approved her yet
// (pending). Carol approved Dr Two. Dr Two has nothing to do with Alice.
const ALICE = 'user_alice', BOB = 'user_bob', CAROL = 'user_carol';
const DR1 = 'user_dr_one', DR2 = 'user_dr_two', ADMIN = 'user_admin';

function seed(): Record<string, Row[]> {
  return {
    user_roles: [
      { id: 'r1', user_id: DR1, role: 'doctor' },
      { id: 'r2', user_id: DR2, role: 'doctor' },
      { id: 'r3', user_id: ADMIN, role: 'admin' },
      { id: 'r4', user_id: ALICE, role: 'patient' },
    ],
    profiles: [
      { id: ALICE, full_name: 'Alice', life_stage: 'pregnancy' },
      { id: BOB, full_name: 'Bob', life_stage: 'menstrual-cycle' },
    ],
    period_tracking: [
      { id: 'pt-alice', user_id: ALICE, period_start_date: '2026-12-01' },
      { id: 'pt-bob', user_id: BOB, period_start_date: '2026-12-03' },
    ],
    current_extracted_data: [
      { id: 'lab-alice', user_id: ALICE, title: 'TSH', value: '2.1', analysis_id: 'an1' },
      { id: 'lab-carol', user_id: CAROL, title: 'AMH', value: '1.0', analysis_id: 'an2' },
    ],
    health_documents: [
      { id: 'doc-alice', user_id: ALICE, file_name: 'scan.pdf', file_path: 'https://x.blob.vercel-storage.com/alice.pdf', uploaded_by_doctor_id: DR1 },
    ],
    appointments: [
      { id: 'apt-alice-dr1', patient_id: ALICE, doctor_id: DR1, scheduled_at: '2027-01-05T09:00:00Z', status: 'scheduled', payment_intent_id: 'pi_alice', payment_status: 'pending', meeting_url: 'https://meet/alice' },
      { id: 'apt-bob-dr1', patient_id: BOB, doctor_id: DR1, scheduled_at: '2027-01-06T09:00:00Z', status: 'scheduled', payment_intent_id: 'pi_bob' },
      { id: 'apt-carol-dr2', patient_id: CAROL, doctor_id: DR2, scheduled_at: '2027-01-07T09:00:00Z', status: 'scheduled', payment_intent_id: 'pi_carol' },
    ],
    doctor_patient_connections: [
      { id: 'c-alice-dr1', patient_id: ALICE, doctor_id: DR1, status: 'approved' },
      { id: 'c-bob-dr1', patient_id: BOB, doctor_id: DR1, status: 'pending' },
      { id: 'c-carol-dr2', patient_id: CAROL, doctor_id: DR2, status: 'approved' },
    ],
    doctor_notes: [
      { id: 'n-dr1-alice', doctor_id: DR1, patient_id: ALICE, title: 'Plan', content: 'x' },
    ],
    doctor_profiles: [
      { id: 'dp1', user_id: DR1, full_name: 'Dr One', verification_status: 'approved', license_number: 'GLN1', verified_by: ADMIN, is_test_only: false },
    ],
    consultation_settings: [
      { id: 'cs1', doctor_id: DR1, consultation_price: 80, stripe_account_id: 'acct_dr1' },
    ],
  };
}

let db: Record<string, Row[]> = seed();

// ── A tiny evaluator for the SQL the handler builds ────────────────────
function cond(clause: string, params: unknown[]): (r: Row) => boolean {
  const c = clause.trim();
  if (c.startsWith('(') && c.endsWith(')')) {
    const parts = c.slice(1, -1).split(' OR ').map(p => cond(p, params));
    return r => parts.some(p => p(r));
  }
  let m = c.match(/^([a-z_]+) = ANY\(\$(\d+)\)$/);
  if (m) { const [, col, i] = m; return r => (params[+i - 1] as unknown[]).includes(r[col]); }
  m = c.match(/^([a-z_.]+) (=|!=|>|>=|<|<=) \$(\d+)$/);
  if (!m) throw new Error(`fake DB cannot read: ${c}`);
  const [, col, op, i] = m;
  const v = params[+i - 1];
  const key = col.includes('.') ? col.split('.')[1] : col;
  return r => {
    const x = r[key] as string;
    switch (op) {
      case '=': return x === v;
      case '!=': return x !== v;
      case '>': return x > (v as string);
      case '>=': return x >= (v as string);
      case '<': return x < (v as string);
      default: return x <= (v as string);
    }
  };
}
function where(sql: string, params: unknown[]): (r: Row) => boolean {
  const m = sql.match(/ WHERE (.*?)( RETURNING \*| ORDER BY .*| LIMIT \d+|$)/);
  if (!m) return () => true;
  const parts = m[1].split(' AND ').map(p => cond(p, params));
  return r => parts.every(p => p(r));
}

async function fakeQuery(sql: string, params: unknown[] = []): Promise<Row[]> {
  // hasDoctorRole (api/_lib/doctor-account.ts)
  if (/^SELECT 1 FROM user_roles WHERE user_id = \$1 AND role = 'doctor'/.test(sql)) {
    return db.user_roles.filter(r => r.user_id === params[0] && r.role === 'doctor').map(() => ({ x: 1 }));
  }
  // doctor_notes insert: approved connection + doctor role
  if (/FROM doctor_patient_connections c\s+JOIN user_roles r/.test(sql)) {
    const ok = db.doctor_patient_connections.some(c => c.doctor_id === params[0] && c.patient_id === params[1] && c.status === 'approved')
      && db.user_roles.some(r => r.user_id === params[0] && r.role === 'doctor');
    return ok ? [{ x: 1 }] : [];
  }
  // doctor_notes update: her own note, connection still approved
  if (/FROM doctor_notes n\s+JOIN doctor_patient_connections c/.test(sql)) {
    const n = db.doctor_notes.find(x => x.id === params[0] && x.doctor_id === params[1]);
    const ok = !!n && db.doctor_patient_connections.some(c => c.doctor_id === n.doctor_id && c.patient_id === n.patient_id && c.status === 'approved');
    return ok ? [{ x: 1 }] : [];
  }
  // doctor_profiles lock check
  if (/verification_status IN \('revoked', 'rejected'\)/.test(sql)) {
    return db.doctor_profiles.filter(p => p.user_id === params[0] && ['revoked', 'rejected'].includes(p.verification_status as string));
  }
  if (/\n/.test(sql)) throw new Error(`fake DB has no rule for: ${sql}`);
  let m = sql.match(/^SELECT (.+?) FROM ([a-z_]+)/);
  if (m) {
    const rows = (db[m[2]] ?? []).filter(where(sql, params));
    return rows.map(r => ({ ...r }));
  }
  m = sql.match(/^DELETE FROM ([a-z_]+)/);
  if (m) {
    const t = m[1];
    const hit = (db[t] ?? []).filter(where(sql, params));
    db[t] = (db[t] ?? []).filter(r => !hit.includes(r));
    return hit;
  }
  m = sql.match(/^UPDATE ([a-z_]+) SET (.+?) WHERE /);
  if (m) {
    const t = m[1];
    const hit = (db[t] ?? []).filter(where(sql, params));
    const sets = m[2].split(', ').filter(s => s !== 'updated_at = now()').map(s => s.match(/^([a-z_]+) = \$(\d+)$/)!);
    for (const r of hit) for (const [, col, i] of sets) r[col] = params[+i - 1];
    return hit.map(r => ({ ...r }));
  }
  m = sql.match(/^INSERT INTO ([a-z_]+) \(([^)]+)\) VALUES/);
  if (m) {
    const cols = m[2].split(', ');
    const row: Row = { id: `new-${Math.random().toString(36).slice(2)}`, server_secret: 'never-sent' };
    cols.forEach((c, i) => { row[c] = params[i]; });
    (db[m[1]] ??= []).push(row);
    return [{ ...row }];
  }
  throw new Error(`fake DB cannot run: ${sql}`);
}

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

async function call(userId: string, body: Record<string, unknown>) {
  vi.mocked(getAuthUser).mockResolvedValue({ id: userId, email: `${userId}@x.test`, sessionId: 's' });
  const res = mockRes();
  await handler({ method: 'POST', headers: { cookie: 'womanie_session=fake', 'x-womanie-client': 'merge-1' }, body } as unknown as VercelRequest, res);
  const rows = (res._body as { rows?: Row[] } | null)?.rows;
  return { status: res._status, rows: rows ?? [], body: res._body };
}
const ids = (rows: Row[]) => rows.map(r => r.id).sort();

beforeEach(() => {
  db = seed();
  query.mockReset();
  query.mockImplementation(fakeQuery);
});

describe('patient: only her own rows', () => {
  it('reads her own rows and nobody else\'s, whatever ids she tries', async () => {
    expect(ids((await call(ALICE, { table: 'period_tracking', operation: 'select' })).rows)).toEqual(['pt-alice']);
    // Bob's real row id, and a made-up one: nothing comes back.
    expect((await call(ALICE, { table: 'period_tracking', operation: 'select', filters: [['id', 'eq', 'pt-bob']] })).rows).toEqual([]);
    expect((await call(ALICE, { table: 'current_extracted_data', operation: 'select', filters: [['id', 'in', ['lab-carol', 'lab-made-up']]] })).rows).toEqual([]);
    // Naming another owner is refused outright.
    expect((await call(ALICE, { table: 'period_tracking', operation: 'select', filters: [['user_id', 'eq', BOB]] })).status).toBe(403);
    expect((await call(ALICE, { table: 'profiles', operation: 'select', filters: [['id', 'eq', BOB]] })).status).toBe(403);
  });

  it('cannot change or delete another patient\'s rows by id', async () => {
    const upd = await call(ALICE, { table: 'period_tracking', operation: 'update', updateData: { period_start_date: '2020-01-01' }, filters: [['id', 'eq', 'pt-bob']] });
    expect(upd.rows).toEqual([]);
    const del = await call(ALICE, { table: 'current_extracted_data', operation: 'delete', filters: [['id', 'eq', 'lab-carol']] });
    expect(del.rows).toEqual([]);
    expect(db.period_tracking.find(r => r.id === 'pt-bob')!.period_start_date).toBe('2026-12-03');
    expect(db.current_extracted_data.some(r => r.id === 'lab-carol')).toBe(true);
  });

  it('refuses update and delete filtered on a column it cannot read back', async () => {
    const upd = await call(ALICE, { table: 'appointments', operation: 'update', updateData: { notes: 'x' }, filters: [['meeting_url', 'gte', 'a']] });
    expect(upd.status).toBe(400);
    const del = await call(ALICE, { table: 'appointments', operation: 'delete', filters: [['meeting_url', 'gte', 'a']] });
    expect(del.status).toBe(400);
  });

  it('sees only her own appointments and connections, without payment fields', async () => {
    const apts = await call(ALICE, { table: 'appointments', operation: 'select' });
    expect(ids(apts.rows)).toEqual(['apt-alice-dr1']);
    expect(apts.rows[0]).not.toHaveProperty('payment_intent_id');
    expect(apts.rows[0]).not.toHaveProperty('meeting_url');
    // Filtering on the doctor does not reach Bob's visit with the same doctor.
    expect(ids((await call(ALICE, { table: 'appointments', operation: 'select', filters: [['doctor_id', 'eq', DR1]] })).rows)).toEqual(['apt-alice-dr1']);
    expect(ids((await call(ALICE, { table: 'doctor_patient_connections', operation: 'select' })).rows)).toEqual(['c-alice-dr1']);
  });

  it('cannot read the doctor\'s notes, profile or settings through /api/db', async () => {
    expect((await call(ALICE, { table: 'doctor_notes', operation: 'select' })).rows).toEqual([]);
    expect((await call(ALICE, { table: 'doctor_notes', operation: 'select', filters: [['patient_id', 'eq', ALICE]] })).rows).toEqual([]);
    expect((await call(ALICE, { table: 'doctor_profiles', operation: 'select' })).rows).toEqual([]);
    expect((await call(ALICE, { table: 'consultation_settings', operation: 'select' })).rows).toEqual([]);
  });

  it('cannot write doctor rows, roles or connections', async () => {
    expect((await call(ALICE, { table: 'doctor_notes', operation: 'insert', insertData: { doctor_id: ALICE, patient_id: ALICE, title: 'x' } })).status).toBe(403);
    expect((await call(ALICE, { table: 'doctor_schedule', operation: 'insert', insertData: { day_of_week: 1 } })).status).toBe(403);
    expect((await call(ALICE, { table: 'user_roles', operation: 'insert', insertData: { role: 'doctor' } })).status).toBe(403);
    expect((await call(ALICE, { table: 'doctor_patient_connections', operation: 'insert', insertData: { patient_id: ALICE, doctor_id: DR2, status: 'approved' } })).status).toBe(403);
  });

  it('her own document comes back without the file URL or the doctor\'s id', async () => {
    const r = await call(ALICE, { table: 'health_documents', operation: 'select' });
    expect(r.rows).toEqual([{ id: 'doc-alice', user_id: ALICE, file_name: 'scan.pdf' }]);
  });
});

describe('doctor: her own rows, and only the patients tied to her', () => {
  it('sees the visits booked with her (approved or still pending), never another doctor\'s', async () => {
    const r = await call(DR1, { table: 'appointments', operation: 'select', filters: [['doctor_id', 'eq', DR1]] });
    expect(ids(r.rows)).toEqual(['apt-alice-dr1', 'apt-bob-dr1']);
    for (const row of r.rows) {
      expect(Object.keys(row).sort()).toEqual(['doctor_id', 'id', 'patient_id', 'scheduled_at', 'status']);
    }
    // Carol is Dr Two's patient: by patient id, by another doctor's id, by the visit id.
    expect((await call(DR1, { table: 'appointments', operation: 'select', filters: [['patient_id', 'eq', CAROL]] })).rows).toEqual([]);
    expect((await call(DR1, { table: 'appointments', operation: 'select', filters: [['doctor_id', 'eq', DR2]] })).rows).toEqual([]);
    expect((await call(DR1, { table: 'appointments', operation: 'select', filters: [['id', 'eq', 'apt-carol-dr2']] })).rows).toEqual([]);
  });

  it('sees her own connection rows only (pending ones show as waiting)', async () => {
    const r = await call(DR1, { table: 'doctor_patient_connections', operation: 'select', filters: [['doctor_id', 'eq', DR1]] });
    expect(ids(r.rows)).toEqual(['c-alice-dr1', 'c-bob-dr1']);
    expect((await call(DR2, { table: 'doctor_patient_connections', operation: 'select', filters: [['patient_id', 'eq', ALICE]] })).rows).toEqual([]);
  });

  it('cannot read any patient\'s health rows through /api/db, even one who approved her', async () => {
    for (const table of ['period_tracking', 'current_extracted_data', 'health_documents', 'profiles']) {
      const owner = table === 'profiles' ? 'id' : 'user_id';
      expect((await call(DR1, { table, operation: 'select', filters: [[owner, 'eq', ALICE]] })).status, table).toBe(403);
      expect((await call(DR1, { table, operation: 'select' })).rows, table).toEqual([]);
    }
    expect((await call(DR1, { table: 'current_extracted_data', operation: 'select', filters: [['id', 'eq', 'lab-alice']] })).rows).toEqual([]);
  });

  it('writes a note only for a patient who approved her', async () => {
    const ok = await call(DR1, { table: 'doctor_notes', operation: 'insert', insertData: { doctor_id: DR1, patient_id: ALICE, title: 'Follow-up', content: 'c' } });
    expect(ok.status).toBe(200);
    expect(ok.rows[0]).not.toHaveProperty('server_secret');
    // Bob is pending, Carol is Dr Two's, and a made-up id is nobody's.
    for (const patient of [BOB, CAROL, 'user_made_up']) {
      expect((await call(DR1, { table: 'doctor_notes', operation: 'insert', insertData: { doctor_id: DR1, patient_id: patient, title: 't' } })).status, patient).toBe(403);
    }
    expect((await call(DR2, { table: 'doctor_notes', operation: 'insert', insertData: { doctor_id: DR2, patient_id: ALICE, title: 't' } })).status).toBe(403);
  });

  it('cannot read, edit or delete another doctor\'s note', async () => {
    expect((await call(DR2, { table: 'doctor_notes', operation: 'select', filters: [['id', 'eq', 'n-dr1-alice']] })).rows).toEqual([]);
    expect((await call(DR2, { table: 'doctor_notes', operation: 'update', updateData: { content: 'y' }, filters: [['id', 'eq', 'n-dr1-alice']] })).status).toBe(403);
    expect((await call(DR2, { table: 'doctor_notes', operation: 'delete', filters: [['id', 'eq', 'n-dr1-alice']] })).rows).toEqual([]);
    expect(db.doctor_notes.find(n => n.id === 'n-dr1-alice')!.content).toBe('x');
  });

  it('her profile and settings come back without the admin\'s fields or the Stripe id', async () => {
    const p = await call(DR1, { table: 'doctor_profiles', operation: 'select', filters: [['user_id', 'eq', DR1]] });
    expect(p.rows).toEqual([{ id: 'dp1', user_id: DR1, full_name: 'Dr One', verification_status: 'approved' }]);
    const s = await call(DR1, { table: 'consultation_settings', operation: 'select', filters: [['doctor_id', 'eq', DR1]] });
    expect(s.rows).toEqual([{ id: 'cs1', doctor_id: DR1, consultation_price: 80 }]);
    expect((await call(DR1, { table: 'consultation_settings', operation: 'upsert', upsertData: { stripe_account_id: 'acct_mine' }, upsertOptions: { onConflict: 'doctor_id' } })).status).toBe(403);
  });
});

describe('admin: no extra reach through /api/db', () => {
  it('reads only her own rows like any account; admin work goes through /api/admin', async () => {
    expect((await call(ADMIN, { table: 'profiles', operation: 'select', filters: [['id', 'eq', ALICE]] })).status).toBe(403);
    expect((await call(ADMIN, { table: 'appointments', operation: 'select' })).rows).toEqual([]);
    expect((await call(ADMIN, { table: 'doctor_patient_connections', operation: 'select' })).rows).toEqual([]);
    expect(ids((await call(ADMIN, { table: 'user_roles', operation: 'select' })).rows)).toEqual(['r3']);
    expect((await call(ADMIN, { table: 'doctor_profiles', operation: 'select' })).rows).toEqual([]);
  });

  it('cannot approve a doctor or grant a role through /api/db', async () => {
    expect((await call(ADMIN, { table: 'user_roles', operation: 'insert', insertData: { user_id: ADMIN, role: 'doctor' } })).status).toBe(403);
    expect((await call(ADMIN, { table: 'doctor_profiles', operation: 'update', updateData: { is_verified: true }, filters: [['user_id', 'eq', DR1]] })).status).toBe(403);
  });
});
