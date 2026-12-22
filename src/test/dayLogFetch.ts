// Test helper: stands in for POST /api/me/day-log (the day-log merge,
// lib/dayLog.ts) in component tests. Each save is handed to `onSave` as the
// row it would write ({ signal_date, ...next }, plus `base`), so tests that
// used to inspect the old whole-row upsert can keep checking the fields.
// onSave returns 'offline' (fetch throws), a status (e.g. 400) or nothing (200).
import { vi } from 'vitest';

export type DayLogSaveSeen = Record<string, unknown> & { signal_date: string; base: unknown };

export function installDayLogFetch(onSave: (row: DayLogSaveSeen) => 'offline' | number | void) {
  const prev = globalThis.fetch;
  const fake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.endsWith('/api/me/day-log')) {
      if (prev) return prev(input, init);
      throw new TypeError('Failed to fetch');
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as { day: string; base: unknown; next: Record<string, unknown> };
    const r = onSave({ signal_date: body.day, ...body.next, base: body.base });
    if (r === 'offline') throw new TypeError('Failed to fetch');
    const status = typeof r === 'number' ? r : 200;
    return new Response(JSON.stringify(status === 200 ? { row: body.next, created: false, changed: true } : { error: 'Invalid request' }), { status });
  });
  globalThis.fetch = fake as unknown as typeof fetch;
  return { fake, restore: () => { globalThis.fetch = prev; } };
}
