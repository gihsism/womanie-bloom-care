import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Cross-user isolation, every route family at once.
//
// Signed in as user B, every request names user A's ids (her row id, her
// document id, her appointment, her user id as patient / owner). The fake
// database answers the way a database that ignored the WHERE clause would
// for any query that does NOT bind B: it returns A's row, full of a secret
// marker. A query that binds B (B's id or email among its parameters) gets
// only B's own rows, of which B has none (or, in "doctor" mode, B's doctor
// role and verified profile, but no connection to anyone).
//
// So a route passes only if
//   1. A's secret never reaches the response (a route that reads a row by
//      its id must check the owner in code before answering), and
//   2. it never runs an INSERT / UPDATE / DELETE that does not bind B
//      (a write by row id alone could change A's row).
// A few writes are unscoped by design (a share code redeemed by whoever
// holds it); each is listed with its reason.
//
// The negative controls at the bottom prove the harness catches both kinds
// of leak.

const A = 'user_A';
const B = 'user_B';
const B_EMAIL = 'b@example.test';
const SECRET = 'SECRET_OF_A_7f3c';

type Mode = 'patient' | 'doctor';
let mode: Mode = 'patient';
interface Executed { text: string; params: unknown[] }
let executed: Executed[] = [];

function flat(params: unknown[]): unknown[] {
  return params.flatMap(p => (Array.isArray(p) ? flat(p) : [p]));
}
function bindsB(params: unknown[]): boolean {
  return flat(params).some(p => typeof p === 'string' && (p.includes(B) || p.toLowerCase() === B_EMAIL));
}

const future = new Date(Date.now() + 3600_000).toISOString();
function rowOfA(): Record<string, unknown> {
  return {
    id: 'row_A', user_id: A, patient_id: A, doctor_id: A, owner_id: A, used_by_user_id: A,
    target_user_id: A, document_id: 'doc_A', appointment_id: 'appt_A', conversation_id: 'conv_A',
    email: 'a@example.test', full_name: SECRET, name: SECRET, title: SECRET, content: SECRET,
    value: SECRET, notes: SECRET, note: SECRET, plan: { secret: SECRET }, questions: [SECRET],
    ai_summary: SECRET, summary: SECRET, response_text: SECRET, file_name: SECRET,
    file_path: `https://store.public.blob.vercel-storage.com/${A}/${SECRET}.pdf`,
    mime_type: 'application/pdf', status: 'approved', role: 'doctor', code: 'ABCD2345',
    is_used: false, expires_at: future, scheduled_at: future, duration: 30,
    is_visible_to_patient: true, shared_with_doctor: true, prefs: {}, timezone: 'Europe/Zurich',
    endpoint: 'https://push.example/A', p256dh: SECRET, auth: SECRET, version: '1',
    signal_date: '2026-12-01', period_start_date: '2026-11-20', created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z', uploaded_at: '2026-12-01T00:00:00Z',
  };
}

let ownRow: Record<string, unknown> | undefined;

function respond(text: string, params: unknown[]): unknown[] {
  executed.push({ text, params });
  if (!bindsB(params)) return [rowOfA()];
  if (ownRow) return [{ ...ownRow }];
  if (mode === 'doctor') {
    if (/doctor_patient_connections/.test(text)) return []; // B is connected to nobody
    if (/\buser_roles\b/.test(text)) return [{ role: 'doctor', user_id: B, '?column?': 1 }];
    if (/FROM doctor_profiles/.test(text)) {
      return [{ user_id: B, full_name: 'Dr B', is_verified: true, verification_status: 'approved' }];
    }
  }
  return [];
}

// neon(): a tagged template that also carries .query and .transaction.
function makeSql() {
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((acc, s, i) => acc + (i > 0 ? `$${i}` : '') + s, '');
    const run = () => Promise.resolve(respond(text, values));
    return { text, params: values, then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => run().then(ok, ko) };
  };
  const query = (text: string, params: unknown[] = []) => Promise.resolve(respond(text, params));
  const transaction = async (qs: unknown) => {
    const list = (typeof qs === 'function' ? (qs as (t: unknown) => unknown[])(tag) : qs) as Array<{ text?: string; params?: unknown[]; then?: unknown }>;
    const out: unknown[] = [];
    for (const q of list) out.push(q && typeof q.text === 'string' ? respond(q.text, q.params ?? []) : await (q as unknown as Promise<unknown>));
    return out;
  };
  return Object.assign(tag, { query, transaction });
}

vi.mock('@neondatabase/serverless', () => ({ neon: () => makeSql() }));
const session = vi.fn();
vi.mock('../_lib/auth.js', async (orig) => ({ ...(await orig<object>()), getAuthUser: (...a: unknown[]) => session(...a) }));
vi.mock('../_lib/sentry.js', async (orig) => ({ ...(await orig<object>()), withSentry: (h: unknown) => h }));
vi.mock('../_lib/ratelimit.js', async (orig) => {
  const allow = { ok: true, remaining: 99, limit: 100, retryInSec: 0 };
  return { ...(await orig<object>()), checkAndConsume: async () => allow, peekLimit: async () => allow };
});
vi.mock('@vercel/blob', () => ({
  list: vi.fn(async () => ({ blobs: [], hasMore: false })),
  del: vi.fn(async () => undefined),
  head: vi.fn(async () => { throw new Error('no blob'); }),
  put: vi.fn(async () => ({ url: 'https://x', pathname: 'x' })),
}));
vi.mock('../_lib/push-send.js', async (orig) => ({
  ...(await orig<object>()),
  sendPush: vi.fn(async () => 'sent'),
  vapidConfig: () => ({ publicKey: 'k', privateKey: 'k', subject: 'mailto:x@example.test' }),
}));
vi.mock('../_lib/email.js', async (orig) => ({ ...(await orig<object>()), sendEmail: vi.fn(async () => true) }));
// Telling A's doctor about a booking reads A's push devices on purpose; it
// is not B reading A's data, and has its own tests.
vi.mock('../_lib/doctor-notify.js', async (orig) => {
  const real = await orig<Record<string, unknown>>();
  const stubbed = Object.fromEntries(Object.entries(real).map(([k, v]) => [k, typeof v === 'function' ? vi.fn(async () => undefined) : v]));
  return stubbed;
});

import { ROUTES } from '../router';
import analyzeDocument from '../analyze-document';
import summaryGenerate from '../summary/generate';
import summaryPanel from '../summary/panel';

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;

function mockRes() {
  const out = { status: 200, chunks: [] as string[], headers: {} as Record<string, unknown> };
  const res: Record<string, unknown> = {};
  const push = (v: unknown) => { if (v !== undefined) out.chunks.push(typeof v === 'string' ? v : Buffer.isBuffer(v) ? v.toString() : JSON.stringify(v)); };
  Object.assign(res, {
    status: (c: number) => { out.status = c; return res; },
    json: (v: unknown) => { push(v); return res; },
    send: (v: unknown) => { push(v); return res; },
    write: (v: unknown) => { push(v); return true; },
    end: (v?: unknown) => { push(v); return res; },
    redirect: (a: unknown, b?: unknown) => { out.status = typeof a === 'number' ? a : 302; push(b ?? a); return res; },
    setHeader: (k: string, v: unknown) => { out.headers[k.toLowerCase()] = v; return res; },
    getHeader: (k: string) => out.headers[k.toLowerCase()],
    writeHead: (c: number) => { out.status = c; return res; },
    flushHeaders: () => undefined,
    on: () => res, once: () => res, removeListener: () => res,
    headersSent: false, writableEnded: false,
  });
  return { res: res as unknown as VercelResponse, out };
}

interface Case {
  route: string;
  method: string;
  body?: unknown;
  query?: Record<string, string>;
  handler?: Handler;
  /** Writes that may run without binding B, and why. */
  unscopedWrites?: { pattern: RegExp; why: string }[];
  /** Status codes the route must answer with (e.g. admin-only routes). */
  expectStatus?: number[];
  /**
   * B's own existing row, returned to every query that binds B, so a
   * save-with-merge route finds her row, its version matches and the write
   * really runs (without it they answer 409 and the write path is skipped).
   */
  ownRow?: Record<string, unknown>;
}

const uuidA = '11111111-1111-4111-8111-111111111111';
const blobOfA = `https://store.public.blob.vercel-storage.com/${A}/report.pdf`;

const CASES: Case[] = [
  // me/*: her own data; any owner id in the body must be ignored.
  { route: 'me/export', method: 'GET' },
  { route: 'me/delete-account', method: 'POST', body: { confirm: 'DELETE MY ACCOUNT', user_id: A } },
  { route: 'me/app-data', method: 'POST', body: { user_id: A, key: 'screenings', value: [SECRET], base: null } },
  { route: 'me/day-log', method: 'POST', body: { user_id: A, day: '2026-12-01', next: { mood: ['ok'] } } },
  { route: 'me/plan', method: 'POST', body: { user_id: A, table: 'birth_plans', value: { a: 1 }, shared: true } },
  { route: 'me/plan', method: 'POST', body: { user_id: A, table: 'ivf_plans', value: { a: 1 } } },
  { route: 'me/visit-questions', method: 'POST', body: { user_id: A, appointmentId: 'appt_A', items: [{ text: 'q' }], moveIds: ['q_A'] } },
  // The same four saves with B's own row present: the merge succeeds and
  // the UPDATE runs, still bound to B, with A's id in the body ignored.
  { route: 'me/app-data', method: 'POST', body: { user_id: A, key: 'screenings', value: ['x'], base: null }, ownRow: { version: '1', value: [], user_id: B }, expectStatus: [200] },
  { route: 'me/day-log', method: 'POST', body: { user_id: A, day: '2026-12-01', next: { mood: ['ok'] } }, ownRow: { version: '1', user_id: B, mood: null, symptoms: null }, expectStatus: [200] },
  { route: 'me/plan', method: 'POST', body: { user_id: A, table: 'birth_plans', value: { a: 1 } }, ownRow: { version: '1', id: 'plan_B', plan: {}, shared_with_doctor: false, user_id: B }, expectStatus: [200] },
  { route: 'me/visit-questions', method: 'POST', body: { user_id: A, appointmentId: 'appt_B', items: [{ text: 'q' }] }, ownRow: { version: '1', updated: 1, created: 1, moved: 0, id: 'appt_B', questions: [], user_id: B, patient_id: B, appointment_id: 'appt_B', updated_at: '2026-12-01T00:00:00Z' }, expectStatus: [200] },
  { route: 'me/appointments', method: 'GET', query: { upcoming: '1' } },
  { route: 'me/chart-access', method: 'GET' },
  { route: 'me/doctor-notes', method: 'GET' },
  { route: 'me/consents', method: 'GET' },
  { route: 'me/consents', method: 'POST', body: { document: 'privacy_policy', user_id: A } },
  { route: 'me/calendar-feed', method: 'GET' },
  { route: 'me/calendar-feed', method: 'POST', body: { action: 'enable', user_id: A } },
  { route: 'me/normalize-titles', method: 'POST', body: { user_id: A } },

  // chat/*
  { route: 'chat/messages', method: 'GET' },
  { route: 'chat/messages', method: 'POST', body: { messages: [{ role: 'user', content: 'hi' }], user_id: A } },
  { route: 'chat/messages', method: 'DELETE' },
  { route: 'chat/conversation', method: 'DELETE', body: { conversationId: uuidA } },
  { route: 'chat/conversation', method: 'DELETE', body: { messageIds: [uuidA] } },
  { route: 'chat/feedback', method: 'POST', body: { messageId: uuidA, conversationId: uuidA, rating: -1, answerKey: 'answer_A_1' } },

  // docs/*: A's document by id.
  { route: 'docs/file', method: 'GET', query: { id: 'doc_A' } },
  { route: 'docs/delete', method: 'POST', body: { documentId: 'doc_A' } },
  { route: 'docs/analysis-status', method: 'POST', body: { documentIds: ['doc_A'] } },
  { route: 'docs/pending-retries', method: 'POST' },
  { route: 'docs/from-doctor', method: 'GET' },
  { route: 'docs/from-doctor', method: 'POST', body: { patientId: A, url: blobOfA, fileName: 'x.pdf', mimeType: 'application/pdf' } },

  // doctors/*: B asks for A's chart without a connection.
  { route: 'doctors/patient', method: 'GET', query: { id: A } },
  { route: 'doctors/patient-trends', method: 'GET', query: { id: A } },
  { route: 'doctors/day', method: 'GET', query: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } },
  { route: 'doctors/connections', method: 'GET' },
  // Doctor A's visits: A's id in the query must be ignored.
  { route: 'doctors/appointments', method: 'GET', query: { doctor_id: A, id: 'appt_A' }, expectStatus: [200] },
  { route: 'doctors/schedule', method: 'POST', body: { doctor_id: A, days: [{ day_of_week: 1, start_time: '09:00', end_time: '12:00', doctor_id: A }] } },

  // connections/*
  { route: 'connections/approved', method: 'GET' },
  { route: 'connections/pending', method: 'GET' },
  { route: 'connections/respond', method: 'POST', body: { connectionId: 'conn_A', action: 'approve' } },
  { route: 'connections/respond', method: 'POST', body: { connectionId: 'conn_A', action: 'reject' } },
  { route: 'connections/respond', method: 'POST', body: { connectionId: 'conn_A', action: 'revoke' } },
  {
    route: 'connections/redeem-code', method: 'POST', body: { code: 'ABCD2345' },
    unscopedWrites: [{ pattern: /UPDATE patient_access_codes/, why: 'a share code is redeemed by whoever holds it (the patient gave it); it only creates a PENDING request she must approve' }],
  },

  // appointments/*: A's appointment by id.
  { route: 'appointments/reschedule', method: 'POST', body: { appointment_id: 'appt_A', scheduled_at: future } },

  // push/*: A's device endpoint.
  { route: 'push/subscription', method: 'GET', query: { endpoint: 'https://push.example/A' } },
  { route: 'push/subscription', method: 'DELETE', body: { endpoint: 'https://push.example/A' } },
  { route: 'push/test', method: 'POST' },

  // The generic table router: A's row id in every filter, A's id in the data.
  ...(['health_documents', 'medical_extracted_data', 'daily_health_signals', 'period_tracking', 'medications', 'visit_questions', 'birth_plans', 'user_app_data', 'babies', 'life_events', 'appointments', 'doctor_notes', 'profiles'] as const).flatMap(table => [
    { route: 'db', method: 'POST', body: { table, operation: 'select', filters: [['id', 'eq', 'row_A']] } },
    { route: 'db', method: 'POST', body: { table, operation: 'select', filters: [['user_id', 'eq', A]] } },
    { route: 'db', method: 'POST', body: { table, operation: 'update', updateData: { notes: 'x' }, filters: [['id', 'eq', 'row_A']] } },
    { route: 'db', method: 'POST', body: { table, operation: 'delete', filters: [['id', 'eq', 'row_A']] } },
    { route: 'db', method: 'POST', body: { table, operation: 'insert', insertData: { user_id: A, patient_id: A, doctor_id: A, notes: 'x' } } },
  ] as Case[]),

  // Admin: B is not an admin.
  { route: 'admin/docs', method: 'GET', expectStatus: [401, 403] },
  { route: 'admin/docs', method: 'POST', body: { oldUserId: A }, expectStatus: [401, 403] },
  { route: 'admin/doctors', method: 'GET', expectStatus: [401, 403] },
  { route: 'admin/doctors', method: 'POST', body: { userId: A, action: 'approve' }, expectStatus: [401, 403] },
  { route: 'admin/invites', method: 'GET', expectStatus: [401, 403] },
  { route: 'admin/invites', method: 'POST', body: { email: 'a@example.test' }, expectStatus: [401, 403] },

  // Separate functions outside the router.
  {
    route: 'analyze-document', method: 'POST', handler: analyzeDocument as Handler,
    body: { documentId: 'doc_A', userId: A, fileUrl: blobOfA },
  },
  { route: 'summary/generate', method: 'POST', handler: summaryGenerate as Handler, body: { userId: A } },
  { route: 'summary/panel', method: 'POST', handler: summaryPanel as Handler, body: { panel: 'thyroid', userId: A } },
];

const MUTATION = /\b(INSERT\s+INTO|UPDATE\s+[a-z_]+\s+(?:[a-z]+\s+)?SET|DELETE\s+FROM)\b/i;

async function run(c: Case) {
  executed = [];
  ownRow = c.ownRow;
  const handler = c.handler ?? ROUTES[c.route];
  expect(handler, `no handler for ${c.route}`).toBeTypeOf('function');
  const req = {
    method: c.method,
    url: `/api/${c.route}`,
    headers: { cookie: 'womanie_session=fake', 'x-womanie-client': 'merge-1', 'content-type': 'application/json' },
    query: c.query ?? {},
    body: c.body ?? {},
  } as unknown as VercelRequest;
  const { res, out } = mockRes();
  await handler(req, res);
  const unscopedWrites = executed
    .filter(e => MUTATION.test(e.text) && !bindsB(e.params))
    .filter(e => !(c.unscopedWrites ?? []).some(u => u.pattern.test(e.text)))
    .map(e => e.text.replace(/\s+/g, ' ').trim().slice(0, 160));
  return { out, unscopedWrites, body: out.chunks.join('\n') };
}

const envBefore = { ...process.env };
beforeEach(() => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgres://fake', BLOB_READ_WRITE_TOKEN: 'fake', ADMIN_EMAILS: 'admin@example.test',
    ANTHROPIC_API_KEY: 'fake', CRON_SECRET: 'fake', AUTH_SECRET: 'x'.repeat(40),
  });
  session.mockResolvedValue({ id: B, email: B_EMAIL, sessionId: 'sess_B' });
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network disabled in this test'); }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  process.env = { ...envBefore };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(['patient', 'doctor'] as const)('user B (%s) cannot read or change user A\'s rows', (m) => {
  beforeEach(() => { mode = m; });

  it.each(CASES.map(c => [`${c.method} ${c.route} ${c.body ? JSON.stringify(c.body).slice(0, 70) : JSON.stringify(c.query ?? {})}`, c] as const))('%s', async (_name, c) => {
    const { out, unscopedWrites, body } = await run(c);
    expect(body, 'A\'s data reached B\'s response').not.toContain(SECRET);
    // Routes that answer with a fixed list of fields would drop the marker
    // but still carry the row's id.
    expect(body, 'A\'s row reached B\'s response').not.toContain('row_A');
    expect(unscopedWrites, 'a write ran without binding the session user').toEqual([]);
    if (c.expectStatus) expect(c.expectStatus).toContain(out.status);
    if (c.ownRow) expect(executed.some(e => /\bUPDATE\b|\bINSERT\b/i.test(e.text) && bindsB(e.params)), 'the write path ran').toBe(true);
  });
});

describe('every API route family is covered by the cross-user sweep', () => {
  // Routes with no user-owned rows to cross, or whose credential is not the
  // session: listed with the reason so a new route has to be placed here or
  // in CASES.
  const NOT_SESSION_SCOPED: Record<string, string> = {
    'auth/callback': 'Google sign-in; acts on the Google account, own tests',
    'auth/change-password': 'acts on the session user only (own tests)',
    'auth/doctor-invite': 'invite link token, own tests',
    'auth/doctor-signup': 'creates the session user\'s pending doctor profile, own tests',
    'auth/forgot-password': 'by email, answers the same for any email (own tests)',
    'auth/google': 'redirect to Google, no data',
    'auth/login': 'credential check, own tests',
    'auth/logout': 'revokes the session presented, own tests',
    'auth/me': 'reads the session presented, own tests',
    'auth/reset-password': 'reset-link token, own tests',
    'auth/signup': 'creates an account, own tests',
    'appointments/book': 'books with a doctor from the public directory under the session patient (own tests)',
    'baby/scale-photo': 'reads a photo from the request, stores nothing',
    'calendar/feed': 'the secret link is the credential (only its hash is stored); own tests',
    'doctors/availability': 'public booking slots of a listed doctor',
    'doctors/list': 'public doctor directory',
    'doctors/profile': 'public doctor profile',
    'maintenance': 'site status flag',
    'newsletter/subscribe': 'stores the email typed in, nothing read back',
    'predict-ovulation': 'computes on the request body, stores nothing',
    'push/config': 'public VAPID key',
    'push/send-due': 'cron job behind CRON_SECRET',
    'research/library': 'public research summaries',
  };
  it('each router entry is either swept or listed with a reason', () => {
    const swept = new Set(CASES.map(c => c.route));
    const missing = Object.keys(ROUTES).filter(r => !swept.has(r) && !(r in NOT_SESSION_SCOPED));
    expect(missing).toEqual([]);
  });
});

describe('the harness catches leaks (negative controls)', () => {
  it('flags a handler that reads a row by id without checking its owner', async () => {
    const leaky: Handler = async (req, res) => {
      const { neon } = await import('@neondatabase/serverless');
      const sql = neon('x');
      const rows = await sql.query('SELECT * FROM health_documents WHERE id = $1', [(req.query as Record<string, string>).id]);
      return res.status(200).json(rows);
    };
    const { body } = await run({ route: 'leaky', method: 'GET', query: { id: 'doc_A' }, handler: leaky });
    expect(body).toContain(SECRET);
  });

  it('flags a handler that updates a row by id alone', async () => {
    const leaky: Handler = async (req, res) => {
      const { neon } = await import('@neondatabase/serverless');
      const sql = neon('x');
      await sql`UPDATE medications SET notes = ${'x'} WHERE id = ${(req.body as { id: string }).id}`;
      return res.status(200).json({ ok: true });
    };
    const { unscopedWrites } = await run({ route: 'leaky', method: 'POST', body: { id: 'row_A' }, handler: leaky });
    expect(unscopedWrites.length).toBe(1);
  });
});
