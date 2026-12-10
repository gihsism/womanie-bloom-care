import { describe, it, expect } from 'vitest';
// @ts-expect-error - plain .mjs script, no type declarations
import { parseArgs, seedStatements, DEFAULT_EMAIL, WEEKDAYS } from './seed-test-doctor.mjs';

type Stmt = [string, unknown[]];

describe('seed-test-doctor (no database)', () => {
  it('is a dry run unless --yes is given', () => {
    expect(parseArgs([])).toEqual({ write: false, email: DEFAULT_EMAIL });
    expect(parseArgs(['--yes']).write).toBe(true);
  });

  it('refuses a doctor email outside @womanie.test, and unknown options', () => {
    expect(() => parseArgs(['--email=dr@clinic.ch'])).toThrow(/@womanie\.test/);
    expect(() => parseArgs(['--email=@womanie.test'])).toThrow(/@womanie\.test/);
    expect(() => parseArgs(['--force'])).toThrow(/Unknown option/);
    expect(parseArgs(['--email=Doc2@Womanie.test']).email).toBe('doc2@womanie.test');
  });

  it('inserts the profile hidden and unapproved, and approves it in the same statement that marks it test-only', () => {
    const s = seedStatements('user_x', DEFAULT_EMAIL) as Stmt[];
    const insert = s.find(([q]) => /INSERT INTO doctor_profiles/.test(q))![0];
    expect(insert).toMatch(/false, 'pending', true/);
    const approve = s.find(([q]) => /UPDATE doctor_profiles/.test(q))![0];
    expect(approve).toMatch(/is_test_only = true/);
    expect(approve).toMatch(/verification_status = 'approved'/);
    // No statement anywhere clears the flag.
    expect(s.some(([q]) => /is_test_only = false/.test(q))).toBe(false);
  });

  it('only inserts what is missing (safe to rerun) and opens bookings Mon-Fri', () => {
    const s = seedStatements('user_x', DEFAULT_EMAIL) as Stmt[];
    for (const [q] of s.filter(([q]) => /^\s*INSERT/.test(q))) {
      expect(q).toMatch(/WHERE NOT EXISTS|ON CONFLICT DO NOTHING/);
    }
    const days = s.filter(([q]) => /INSERT INTO doctor_schedule/.test(q)).map(([, p]) => p[1]);
    expect(days).toEqual(WEEKDAYS);
    expect(s.some(([q]) => /UPDATE consultation_settings SET is_available = true/.test(q))).toBe(true);
  });

  it('sets a password only when one is given', () => {
    expect((seedStatements('user_x', DEFAULT_EMAIL) as Stmt[]).some(([q]) => /SET password_hash/.test(q))).toBe(false);
    expect((seedStatements('user_x', DEFAULT_EMAIL, '$2a$10$hash') as Stmt[]).some(([q]) => /SET password_hash/.test(q))).toBe(true);
  });
});
