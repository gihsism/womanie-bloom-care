// Thin client facade over /api/db (Neon). Exposes a fluent query builder
// (.from(...).select(...).eq(...).order(...).single()) plus .functions.invoke()
// and .auth helpers so page code can use one import.

import { onClientOutdated } from '@/lib/clientOutdated';

const API_BASE = '/api';

// Marks this app version as one that saves visit questions, the day log,
// account data and plans through the merge endpoints. /api/db refuses
// whole-row writes to those tables without it (api/_lib/whole-row-retire.ts).
// Keep in sync with CLIENT_HEADER / CLIENT_MARKER there.
export const CLIENT_HEADERS = { 'X-Womanie-Client': 'merge-1' } as const;

// Extends PromiseLike so `await db.from(...).select(...)...` resolves to a
// typed { data, error } instead of `unknown` — without this the await operand
// is an untyped thenable, which both errors (TS1320) and makes every `.data`
// access an error (TS18046/TS2339) across the app.
//
// `data: any` is the one deliberate loose boundary in the codebase: rows come
// back from /api/db untyped, and call sites narrow them locally. Params, by
// contrast, only get serialized into the request body, so `unknown` suffices.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbResult = { data: any; error: unknown };

interface QueryBuilder extends PromiseLike<DbResult> {
  select: (columns?: string) => QueryBuilder;
  insert: (data: unknown) => QueryBuilder;
  update: (data: unknown) => QueryBuilder;
  delete: () => QueryBuilder;
  upsert: (data: unknown, options?: { onConflict?: string }) => QueryBuilder;
  eq: (column: string, value: unknown) => QueryBuilder;
  neq: (column: string, value: unknown) => QueryBuilder;
  gt: (column: string, value: unknown) => QueryBuilder;
  gte: (column: string, value: unknown) => QueryBuilder;
  lt: (column: string, value: unknown) => QueryBuilder;
  lte: (column: string, value: unknown) => QueryBuilder;
  in: (column: string, values: unknown[]) => QueryBuilder;
  order: (column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => QueryBuilder;
  limit: (count: number) => QueryBuilder;
  single: () => Promise<DbResult>;
  maybeSingle: () => Promise<DbResult>;
  // `then` is provided by the PromiseLike base (makes the builder awaitable).
}

function createQueryBuilder(table: string): QueryBuilder {
  let operation = 'select';
  let selectColumns = '*';
  let insertData: unknown = null;
  let updateData: unknown = null;
  let upsertData: unknown = null;
  let upsertOptions: { onConflict?: string } | null = null;
  const filters: [string, string, unknown][] = [];
  let orderBy: { column: string; ascending: boolean } | null = null;
  let limitCount: number | null = null;
  let isSingle = false;
  let isMaybeSingle = false;

  const builder: QueryBuilder = {
    select(columns = '*') { selectColumns = columns; if (!insertData && !updateData && !upsertData) operation = 'select'; return builder; },
    insert(data) { insertData = data; operation = 'insert'; return builder; },
    update(data) { updateData = data; operation = 'update'; return builder; },
    delete() { operation = 'delete'; return builder; },
    upsert(data, opts) { upsertData = data; upsertOptions = opts ?? null; operation = 'upsert'; return builder; },
    eq(col, val) { filters.push([col, 'eq', val]); return builder; },
    neq(col, val) { filters.push([col, 'neq', val]); return builder; },
    gt(col, val) { filters.push([col, 'gt', val]); return builder; },
    gte(col, val) { filters.push([col, 'gte', val]); return builder; },
    lt(col, val) { filters.push([col, 'lt', val]); return builder; },
    lte(col, val) { filters.push([col, 'lte', val]); return builder; },
    in(col, vals) { filters.push([col, 'in', vals]); return builder; },
    order(col, opts) { orderBy = { column: col, ascending: opts?.ascending ?? true }; return builder; },
    limit(count) { limitCount = count; return builder; },
    single() { isSingle = true; return execute(); },
    maybeSingle() { isMaybeSingle = true; return execute(); },
    then(onfulfilled, onrejected) { return execute().then(onfulfilled, onrejected); },
  };

  async function execute(): Promise<DbResult> {
    try {
      const body = JSON.stringify({
        table, operation, selectColumns,
        insertData, updateData, upsertData, upsertOptions,
        filters, orderBy, limitCount,
        isSingle, isMaybeSingle,
      });
      const reply = await send(operation, body);

      if (!reply.ok) {
        const err = reply.json ?? { error: 'Request failed' };
        if (reply.status === 426) onClientOutdated();
        return { data: null, error: err };
      }

      const result = reply.json as { rows?: unknown[] };

      if (isSingle || isMaybeSingle) {
        return { data: result.rows?.[0] || null, error: null };
      }
      return { data: result.rows || [], error: null };
    } catch (error) {
      return { data: null, error };
    }
  }

  return builder;
}

// Identical reads in flight at the same moment share one request. The Stage
// tab mounts many cards at once and several ask for exactly the same rows
// (QA 2026-12-24: the same lab-results read 4 times, the period list and
// day logs twice each, in the same millisecond). Each caller still gets its
// own copy of the rows, so one card sorting or changing its array cannot
// touch another's. Only reads are shared, only while in flight (nothing is
// cached), and any write starts a fresh round, so a read issued after a
// save never gets an answer from before it.
type Reply = { ok: boolean; status: number; json: unknown };
const inflightReads = new Map<string, Promise<Reply>>();

function post(body: string): Promise<Reply> {
  return fetch(`${API_BASE}/db`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...CLIENT_HEADERS },
    body,
  }).then(async resp => ({
    ok: resp.ok,
    status: resp.status,
    json: await resp.json().catch(() => (resp.ok ? Promise.reject(new Error('Invalid JSON')) : null)),
  }));
}

const copy = <T,>(v: T): T => (v === null || typeof v !== 'object' ? v : structuredClone(v));

async function send(operation: string, body: string): Promise<Reply> {
  if (operation !== 'select') {
    inflightReads.clear();
    return post(body);
  }
  let shared = inflightReads.get(body);
  if (!shared) {
    shared = post(body);
    inflightReads.set(body, shared);
    const done = () => { if (inflightReads.get(body) === shared) inflightReads.delete(body); };
    shared.then(done, done);
  }
  const reply = await shared;
  return { ...reply, json: copy(reply.json) };
}

// DB client facade that routes queries to our /api/db endpoint (Neon)
export const db = {
  from: (table: string) => createQueryBuilder(table),
  auth: {
    getUser: async () => ({ data: { user: null }, error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
    signOut: async () => {
      window.location.href = '/api/auth/logout';
    },
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signInWithOAuth: async () => ({ data: null, error: null }),
    signInWithPassword: async () => ({ data: null, error: { message: 'Use /api/auth/login (JWT auth)' } }),
    signUp: async () => ({ data: null, error: { message: 'Use /api/auth/signup (JWT auth)' } }),
    resetPasswordForEmail: async () => ({ data: null, error: { message: 'Use /api/auth/change-password' } }),
  },
  storage: {
    from: () => ({
      upload: async () => ({ error: { message: 'Use Vercel Blob for storage' } }),
      download: async () => ({ data: null, error: { message: 'Use Vercel Blob for storage' } }),
      createSignedUrl: async () => ({ data: null, error: null }),
      remove: async () => ({ data: null, error: null }),
    }),
  },
  functions: {
    invoke: async (name: string, options?: { body: unknown }) => {
      const resp = await fetch(`/api/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options?.body || {}),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: 'Function call failed' }));
        throw new Error(err.error || 'Function error');
      }
      return { data: await resp.json(), error: null };
    },
  },
};
