// Saving one item of her account-synced device data (user_app_data,
// migration 011: blood-pressure and weight logs, EPDS answers, screenings,
// the hospital-bag checklist, ticks...) without losing what another tab or
// device saved.
//
// Before, every save sent this device's whole copy and replaced the
// account's (upsert, last write wins). A phone left open since yesterday
// that added one reading wiped the readings added on the laptop since, and
// the laptop then took that shorter list from the account on its next load.
//
// Now the device sends `base` (the value it last saw in the account) with
// its new value, and the merge runs here on the row as stored (merge3.ts):
// her edit is applied on top of whatever was saved elsewhere meanwhile.
// The write is a compare-and-swap on the row version (Postgres xmin); if
// another save landed in between, the merge runs again on the new value.
// A first save of an item creates the row (ON CONFLICT DO NOTHING: if
// another save created it meanwhile, the merge runs on that one).
//
// No new table or column. Rows are always the session user's (user_id from
// the session, never from the body), as /api/db scopes user_app_data.

import { merge3, sameJson } from './merge3.js';
import { jitter } from './visit-questions-append.js';

const MAX_ATTEMPTS = 5;
export const MAX_KEY_CHARS = 120;
/** A single item is small (a log of readings); anything bigger is refused. */
export const MAX_VALUE_BYTES = 256 * 1024;

export interface AppDataStore {
  read(userId: string, key: string): Promise<{ version: string; value: unknown } | null>;
  /** Writes only if the row is still at `version`; false if it changed meanwhile. */
  update(userId: string, key: string, version: string, value: unknown): Promise<boolean>;
  /** Creates the row; false if it exists by now. */
  create(userId: string, key: string, value: unknown): Promise<boolean>;
}

export interface AppDataSaveRequest {
  key: string;
  value: unknown;
  /** What this device last saw in the account; undefined = unknown (nothing is removed). */
  base?: unknown;
}

export type AppDataSaveResult =
  | { ok: true; value: unknown; merged: boolean; created: boolean }
  | { ok: false; error: 'conflict' };

/** JSONB may come back as a JSON string from old saves that stored one; read it as its value. */
export function parseStoredValue(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const s = raw.trim();
  if (!(s.startsWith('[') || s.startsWith('{'))) return raw;
  try { return JSON.parse(s); } catch { return raw; }
}

export async function saveAppData(
  store: AppDataStore,
  userId: string,
  req: AppDataSaveRequest,
  pause: () => Promise<void> = jitter,
): Promise<AppDataSaveResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await pause();
    const row = await store.read(userId, req.key);
    if (!row || row.value === null || row.value === undefined) {
      if (row) {
        if (await store.update(userId, req.key, row.version, req.value)) return { ok: true, value: req.value, merged: false, created: false };
        continue;
      }
      if (await store.create(userId, req.key, req.value)) return { ok: true, value: req.value, merged: false, created: true };
      continue; // Created by another save meanwhile: merge into that one.
    }
    const theirs = parseStoredValue(row.value);
    const value = merge3(req.base, req.value, theirs);
    const merged = !sameJson(value, req.value);
    if (sameJson(value, theirs)) return { ok: true, value, merged, created: false }; // Already so.
    if (await store.update(userId, req.key, row.version, value)) return { ok: true, value, merged, created: false };
  }
  return { ok: false, error: 'conflict' };
}

/** Validates the request body; null when it is not one. */
export function parseAppDataRequest(body: unknown, allowedKeys?: ReadonlySet<string>): AppDataSaveRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const key = b.key;
  if (typeof key !== 'string' || !key || key.length > MAX_KEY_CHARS) return null;
  if (allowedKeys && !allowedKeys.has(key)) return null;
  if (!('value' in b) || b.value === undefined || b.value === null) return null;
  let size = 0;
  try { size = JSON.stringify(b.value).length + (b.base === undefined ? 0 : JSON.stringify(b.base).length); } catch { return null; }
  if (size > MAX_VALUE_BYTES * 2) return null;
  return { key, value: b.value, base: b.base === null ? undefined : b.base };
}

type Sql = { query: (text: string, params: unknown[]) => Promise<unknown> };
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : []) as Array<Record<string, unknown>>;

export function neonAppDataStore(sql: Sql): AppDataStore {
  return {
    async read(userId, key) {
      const rows = rowsOf(await sql.query(
        `SELECT xmin::text AS version, value FROM user_app_data WHERE user_id = $1 AND key = $2`,
        [userId, key],
      ));
      return rows[0] ? { version: String(rows[0].version), value: rows[0].value } : null;
    },
    async update(userId, key, version, value) {
      // xmin changes with every write to the row: a save that came in after
      // our read makes this match nothing, and the merge runs again.
      const rows = rowsOf(await sql.query(
        `UPDATE user_app_data SET value = $4::jsonb, updated_at = now()
          WHERE user_id = $1 AND key = $2 AND xmin::text = $3
          RETURNING id`,
        [userId, key, version, JSON.stringify(value)],
      ));
      return rows.length > 0;
    },
    async create(userId, key, value) {
      const rows = rowsOf(await sql.query(
        `INSERT INTO user_app_data (user_id, key, value) VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (user_id, key) DO NOTHING
         RETURNING id`,
        [userId, key, JSON.stringify(value)],
      ));
      return rows.length > 0;
    },
  };
}
