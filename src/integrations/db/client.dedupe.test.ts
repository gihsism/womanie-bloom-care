// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { db } from './client';

// Identical reads in flight share one request (QA 2026-12-24: the Stage tab
// asked for the same lab results 4 times at once).
describe('db client: identical reads in flight share one request', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  const deferredFetch = () => {
    const pending: Array<() => void> = [];
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>(resolve => {
      pending.push(() => resolve(new Response(JSON.stringify({ rows: [{ id: 'r1', title: 'TSH' }] }), { status: 200 })));
    }));
    vi.stubGlobal('fetch', fetchMock);
    // The builder sends on its first then(); let those jobs run, then answer.
    const flush = async () => {
      await new Promise(r => setTimeout(r, 0));
      while (pending.length) pending.shift()!();
    };
    return { fetchMock, flush };
  };

  it('four identical reads at once -> one request, and each caller gets its own copy', async () => {
    const { fetchMock, flush } = deferredFetch();
    const q = () => db.from('current_extracted_data').select('title').eq('user_id', 'u1').eq('data_type', 'lab_result');
    const all = Promise.all([q(), q(), q(), q()]);
    await flush();
    const results = await all;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.every(r => r.data.length === 1 && r.error === null)).toBe(true);
    results[0].data.push({ id: 'x' });
    results[1].data[0].title = 'changed';
    expect(results[2].data).toEqual([{ id: 'r1', title: 'TSH' }]);
  });

  it('different reads are not shared', async () => {
    const { fetchMock, flush } = deferredFetch();
    const all = Promise.all([
      db.from('period_tracking').select('*').eq('user_id', 'u1'),
      db.from('period_tracking').select('*').eq('user_id', 'u1').limit(1),
    ]);
    await flush();
    await all;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a read issued after a write starts a new request, never joins one from before the save', async () => {
    const { fetchMock, flush } = deferredFetch();
    const read = () => db.from('medications').select('*').eq('user_id', 'u1');
    const all = Promise.all([read(), db.from('medications').update({ dose: '2' }).eq('id', 'm1'), read()]);
    await flush();
    await all;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('writes are never shared, and a finished read is not cached', async () => {
    const { fetchMock, flush } = deferredFetch();
    const w = () => db.from('medications').insert({ name: 'x' });
    const ws = Promise.all([w(), w()]);
    await flush();
    await ws;
    const r1 = Promise.resolve(db.from('medications').select('*')); await flush(); await r1;
    const r2 = Promise.resolve(db.from('medications').select('*')); await flush(); await r2;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
