// Old app versions' whole-row writes through /api/db (api/_lib/whole-row-retire.ts).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const query = vi.fn();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
vi.mock('../_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));

import handler from './db';
import { getAuthUser } from '../_lib/auth.js';
import {
  CLIENT_HEADER, CLIENT_MARKER, checkWholeRowWrite, cutoffMs, DEFAULT_CUTOFF, isRetiredWrite, wholeRowCounts,
} from '../_lib/whole-row-retire.js';
import { readFileSync } from 'node:fs';

const USER = { id: 'user_test', email: 't@example.test', sessionId: 's1' };
const MARKED = { 'x-womanie-client': 'merge-1' };
const BEFORE = new Date('2027-01-18T12:00:00Z');
const AFTER = new Date('2027-01-19T00:00:01Z');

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
const req = (body: unknown, headers: Record<string, string> = {}) =>
  ({ method: 'POST', headers: { cookie: 'womanie_session=fake', ...headers }, body }) as unknown as VercelRequest;

// What each old version sent, per table (fake values only).
const OLD_WRITES: Record<string, Array<Record<string, unknown>>> = {
  visit_questions: [
    { operation: 'upsert', upsertData: { appointment_id: 'a1', questions: [] }, upsertOptions: { onConflict: 'user_id,appointment_id' } },
    { operation: 'update', updateData: { questions: [] }, filters: [['appointment_id', 'eq', 'a1']] },
    { operation: 'insert', insertData: { appointment_id: 'a1', questions: [] } },
  ],
  daily_health_signals: [
    { operation: 'upsert', upsertData: { signal_date: '2027-01-20', mood: [] }, upsertOptions: { onConflict: 'user_id,signal_date' } },
    { operation: 'update', updateData: { notes: 'x' }, filters: [['signal_date', 'eq', '2027-01-20']] },
    { operation: 'insert', insertData: { signal_date: '2027-01-20' } },
  ],
  user_app_data: [
    { operation: 'upsert', upsertData: { key: 'k', value: '[]' }, upsertOptions: { onConflict: 'user_id,key' } },
    { operation: 'update', updateData: { value: '[]' }, filters: [['key', 'eq', 'k']] },
    { operation: 'insert', insertData: { key: 'k', value: '[]' } },
  ],
  ivf_plans: [
    { operation: 'upsert', upsertData: { plan: {} }, upsertOptions: { onConflict: 'user_id' } },
    { operation: 'update', updateData: { plan: {} } },
    { operation: 'insert', insertData: { plan: {} } },
  ],
  birth_plans: [
    { operation: 'upsert', upsertData: { plan: { shared: true } }, upsertOptions: { onConflict: 'user_id' } },
    { operation: 'update', updateData: { plan: { shared: true } } },
    { operation: 'insert', insertData: { plan: {} } },
  ],
  medications: [
    { operation: 'update', updateData: { name: 'A', dose: '1', active: true, reminder_times: [] }, filters: [['id', 'eq', 'm1']] },
    { operation: 'upsert', upsertData: { id: 'm1', name: 'A' } },
  ],
};

describe('/api/db: whole-row writes from old app versions', () => {
  beforeEach(() => {
    vi.mocked(getAuthUser).mockResolvedValue(USER);
    query.mockReset();
    query.mockResolvedValue([]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    delete process.env.WHOLE_ROW_WRITES_CUTOFF;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete process.env.WHOLE_ROW_WRITES_CUTOFF;
  });

  for (const [table, writes] of Object.entries(OLD_WRITES)) {
    describe(table, () => {
      for (const w of writes) {
        it(`${w.operation} without the marker is refused after the cutoff (426, reload), and nothing runs`, async () => {
          vi.setSystemTime(AFTER);
          const res = mockRes();
          await handler(req({ table, ...w }), res);
          expect(res._status).toBe(426);
          expect(res._body).toMatchObject({ code: 'client_outdated', reload: true });
          expect(query).not.toHaveBeenCalled();
        });

        it(`${w.operation} without the marker still goes through before the cutoff`, async () => {
          vi.setSystemTime(BEFORE);
          const res = mockRes();
          await handler(req({ table, ...w }), res);
          expect(res._status).toBe(200);
          expect(query).toHaveBeenCalled();
        });

        it(`${w.operation} from the current app (marker) is unaffected after the cutoff`, async () => {
          vi.setSystemTime(AFTER);
          const res = mockRes();
          await handler(req({ table, ...w }, MARKED), res);
          expect(res._status).toBe(200);
          expect(query).toHaveBeenCalled();
        });
      }

      it('reads without the marker stay allowed after the cutoff', async () => {
        vi.setSystemTime(AFTER);
        const res = mockRes();
        await handler(req({ table, operation: 'select' }), res);
        expect(res._status).toBe(200);
        expect(query).toHaveBeenCalledTimes(1);
      });

      it('deletes without the marker stay allowed after the cutoff', async () => {
        vi.setSystemTime(AFTER);
        const res = mockRes();
        await handler(req({ table, operation: 'delete', filters: [['id', 'eq', 'x']] }), res);
        expect(res._status).toBe(200);
      });
    });
  }

  it('adding a new medicine from an old version is not refused (a new row undoes nothing)', async () => {
    vi.setSystemTime(AFTER);
    const res = mockRes();
    await handler(req({ table: 'medications', operation: 'insert', insertData: { name: 'A' } }), res);
    expect(res._status).toBe(200);
  });

  it('other tables are not touched by the cutoff', async () => {
    vi.setSystemTime(AFTER);
    const res = mockRes();
    await handler(req({ table: 'period_tracking', operation: 'upsert', upsertData: { start_date: '2027-01-01' } }), res);
    expect(res._status).toBe(200);
  });

  it('a wrong marker counts as no marker', async () => {
    vi.setSystemTime(AFTER);
    const res = mockRes();
    await handler(req({ table: 'birth_plans', operation: 'upsert', upsertData: { plan: {} } }, { 'x-womanie-client': 'merge-0' }), res);
    expect(res._status).toBe(426);
  });

  it('the cutoff comes from WHOLE_ROW_WRITES_CUTOFF (earlier date = refused sooner)', async () => {
    vi.setSystemTime(BEFORE);
    process.env.WHOLE_ROW_WRITES_CUTOFF = '2026-12-23';
    const res = mockRes();
    await handler(req({ table: 'ivf_plans', operation: 'upsert', upsertData: { plan: {} } }), res);
    expect(res._status).toBe(426);
  });

  it('an unreadable cutoff falls back to the default, never to "no cutoff"', () => {
    expect(cutoffMs('soon')).toBe(Date.parse(DEFAULT_CUTOFF));
    // Date.parse('1') is 2001: anything but strict YYYY-MM-DD is the default.
    for (const bad of ['1', '2027', '2027-1-5', '2027-01-19T00:00', 'Jan 5 2027', '']) {
      expect(cutoffMs(bad)).toBe(Date.parse(DEFAULT_CUTOFF));
    }
    expect(cutoffMs(' 2027-02-01 ')).toBe(Date.parse('2027-02-01'));
    expect(cutoffMs(undefined)).toBe(Date.parse('2027-01-19'));
  });

  it('refusals are logged as counts with table and operation only, no user or row data', async () => {
    vi.setSystemTime(AFTER);
    const warn = vi.mocked(console.warn);
    const before = wholeRowCounts().refused;
    await handler(req({ table: 'birth_plans', operation: 'upsert', upsertData: { plan: { note: 'PRIVATE-TEXT' } } }), mockRes());
    expect(wholeRowCounts().refused).toBe(before + 1);
    const logged = warn.mock.calls.map(c => c.join(' ')).join('\n');
    expect(logged).toContain('"verdict":"refuse"');
    expect(logged).toContain('"table":"birth_plans"');
    expect(logged).not.toContain('PRIVATE-TEXT');
    expect(logged).not.toContain(USER.id);
    expect(logged).not.toContain(USER.email);
  });

  it('the marker the client sends is the one the server expects', () => {
    // Read as text: the API build does not compile the browser code.
    const src = readFileSync(new URL('../../src/integrations/db/client.ts', import.meta.url), 'utf8');
    const m = src.match(/CLIENT_HEADERS = \{ '([^']+)': '([^']+)' \}/);
    expect(m).not.toBeNull();
    expect(m![1].toLowerCase()).toBe(CLIENT_HEADER);
    expect(m![2]).toBe(CLIENT_MARKER);
    const headers = { [m![1].toLowerCase()]: m![2] };
    expect(checkWholeRowWrite({ table: 'birth_plans', operation: 'upsert', headers, now: AFTER.getTime() })).toBe('allow');
  });

  it('only writes are retired; unknown names never match', () => {
    expect(isRetiredWrite('birth_plans', 'select')).toBe(false);
    expect(isRetiredWrite('birth_plans', 'delete')).toBe(false);
    expect(isRetiredWrite('constructor', 'update')).toBe(false);
    expect(isRetiredWrite('medications', 'insert')).toBe(false);
  });
});
