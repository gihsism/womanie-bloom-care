#!/usr/bin/env node
// Seeds the hidden TEST doctor: a doctor account that only test accounts
// (emails ending @womanie.test, e.g. ux-review@womanie.test) see in Find a
// doctor and can book, so booking can be tested on the live site without a
// real patient ever seeing or booking it.
//
// How it stays hidden: doctor_profiles.is_test_only = true (migration 031).
// /api/doctors/list and /api/doctors/profile filter such doctors out for
// everyone else, and /api/appointments/book answers 404 to anyone else.
// /api/db refuses writes to the column, so only this script sets it.
//
// Usage (dry run by default: prints what it would do, writes nothing):
//   DATABASE_URL=postgres://... node scripts/seed-test-doctor.mjs
//   DATABASE_URL=postgres://... node scripts/seed-test-doctor.mjs --yes
//
// Options / env:
//   --yes                    actually write (otherwise dry run)
//   --email=<addr>           doctor login, must end @womanie.test
//                            (default test-doctor@womanie.test)
//   TEST_DOCTOR_PASSWORD     optional: sets a password so you can sign in as
//                            the doctor (bcrypt, as the app). Without it the
//                            account has no password; booking still works.
//
// DATABASE_URL is read from the environment ONLY (never from .env.local),
// so it cannot hit a database by accident. Run migration 031 first:
//   node scripts/apply-migration.mjs db/migrations/031_doctor_test_only.sql
//
// Safe to run again: every insert is "only if missing"; reruns re-assert
// the test-only flag, approval, bookings on, and the Mon-Fri hours. The
// whole seed is one transaction, and the profile is marked test-only in
// the same statement that approves it, so the doctor is never visible to
// real patients, not even for a moment.

import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

export const TEST_DOMAIN = '@womanie.test';
export const DEFAULT_EMAIL = 'test-doctor@womanie.test';
export const DOCTOR_NAME = 'Test Doctor (Womanie QA)';
// day_of_week as JS getUTCDay (0 = Sunday), as api/_lib/practice-time.ts.
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const HOURS = { start: '08:00', end: '18:00' };

export function parseArgs(argv) {
  const out = { write: false, email: DEFAULT_EMAIL };
  for (const a of argv) {
    if (a === '--yes') out.write = true;
    else if (a.startsWith('--email=')) out.email = a.slice('--email='.length).trim().toLowerCase();
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.email.endsWith(TEST_DOMAIN) || out.email.length <= TEST_DOMAIN.length) {
    throw new Error(`The doctor email must end in ${TEST_DOMAIN} (got "${out.email}").`);
  }
  return out;
}

/**
 * The statements of the seed, in order: [sql, params][]. Pure, so the
 * tests can check them without a database.
 */
export function seedStatements(userId, email, passwordHash = null) {
  const s = [];
  s.push([
    `INSERT INTO auth_users (id, email, name, password_hash)
     SELECT $1, $2, $3, $4
      WHERE NOT EXISTS (SELECT 1 FROM auth_users WHERE id = $1)`,
    [userId, email, DOCTOR_NAME, passwordHash],
  ]);
  if (passwordHash) {
    s.push(['UPDATE auth_users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]]);
  }
  // Inserted hidden and unapproved; the next statement flips approval and
  // the test-only flag together.
  s.push([
    `INSERT INTO doctor_profiles (user_id, full_name, specialties, bio, is_verified, verification_status, is_test_only)
     SELECT $1, $2, $3, $4, false, 'pending', true
      WHERE NOT EXISTS (SELECT 1 FROM doctor_profiles WHERE user_id = $1)`,
    [userId, DOCTOR_NAME, ['Gynaecology'], 'Test account for booking checks. Only test accounts see this doctor.'],
  ]);
  s.push([
    `UPDATE doctor_profiles
        SET is_test_only = true, is_verified = true, verification_status = 'approved',
            verified_at = COALESCE(verified_at, now()), full_name = $2
      WHERE user_id = $1`,
    [userId, DOCTOR_NAME],
  ]);
  s.push([`INSERT INTO user_roles (user_id, role) VALUES ($1, 'doctor') ON CONFLICT DO NOTHING`, [userId]]);
  s.push([
    `INSERT INTO consultation_settings (doctor_id, consultation_price, consultation_duration, is_available, currency, video_enabled)
     SELECT $1, 0, 30, true, 'CHF', true
      WHERE NOT EXISTS (SELECT 1 FROM consultation_settings WHERE doctor_id = $1)`,
    [userId],
  ]);
  s.push(['UPDATE consultation_settings SET is_available = true WHERE doctor_id = $1', [userId]]);
  for (const day of WEEKDAYS) {
    s.push([
      `INSERT INTO doctor_schedule (doctor_id, day_of_week, start_time, end_time, is_active)
       SELECT $1, $2, $3, $4, true
        WHERE NOT EXISTS (SELECT 1 FROM doctor_schedule WHERE doctor_id = $1 AND day_of_week = $2)`,
      [userId, day, HOURS.start, HOURS.end],
    ]);
  }
  return s;
}

async function main(argv) {
  const opts = parseArgs(argv);
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Set DATABASE_URL in the environment (this script never reads .env.local).');
    return 2;
  }
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);

  const col = await sql.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'doctor_profiles' AND column_name = 'is_test_only'`,
    [],
  );
  if (col.length === 0) {
    console.error('Migration 031 is not applied (doctor_profiles.is_test_only is missing). Run it first:\n  node scripts/apply-migration.mjs db/migrations/031_doctor_test_only.sql');
    return 2;
  }

  const existing = await sql.query('SELECT id FROM auth_users WHERE lower(email) = $1 LIMIT 1', [opts.email]);
  if (existing[0]) {
    // Never turn an existing patient test account (ux-review@womanie.test)
    // into a doctor: an existing address must already be a doctor.
    const prof = await sql.query('SELECT 1 FROM doctor_profiles WHERE user_id = $1', [existing[0].id]);
    if (prof.length === 0) {
      console.error(`${opts.email} already exists and is not a doctor account. Pick another --email.`);
      return 2;
    }
  }
  const userId = existing[0]?.id ?? 'user_' + randomUUID().replace(/-/g, '').slice(0, 20);
  let passwordHash = null;
  if (process.env.TEST_DOCTOR_PASSWORD) {
    const bcrypt = (await import('bcryptjs')).default;
    passwordHash = await bcrypt.hash(process.env.TEST_DOCTOR_PASSWORD, 10);
  }
  const statements = seedStatements(userId, opts.email, passwordHash);

  const host = (() => { try { return new URL(url).host; } catch { return '(unparsed)'; } })();
  console.log(`database: ${host}\ndoctor:   ${opts.email} (${existing[0] ? 'existing account' : 'new account'} ${userId})\nmode:     ${opts.write ? 'WRITE' : 'dry run (add --yes to write)'}\n`);
  for (const [q] of statements) console.log('  ' + q.replace(/\s+/g, ' ').trim().slice(0, 110));
  if (!opts.write) return 0;

  await sql.transaction(statements.map(([q, p]) => sql.query(q, p)));
  console.log('\nDone. Sign in as a @womanie.test patient and open Find a doctor.');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error('Could not run:', e?.message ?? e);
      process.exit(2);
    });
}
