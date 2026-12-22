// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// visit_questions rows for this test; reads and writes recorded.
let rows: Array<{ appointment_id: string; questions: unknown }> = [];
let readError: unknown = null;
let upsertError: unknown = null;
const upserts: Array<Record<string, unknown>> = [];
const deletes: Array<Array<[string, unknown]>> = [];
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const eqs: Array<[string, unknown]> = [];
      let deleting = false;
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = (k: string, v: unknown) => { eqs.push([k, v]); return q; };
      q.delete = () => { deleting = true; return q; };
      q.upsert = (row: Record<string, unknown>) => { upserts.push(row); return Promise.resolve({ error: upsertError }); };
      q.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => {
        if (deleting) { deletes.push(eqs); return Promise.resolve({ error: null }).then(ok, bad); }
        return Promise.resolve({ data: readError ? null : rows, error: readError }).then(ok, bad);
      };
      return q;
    },
  },
}));
const emitted = vi.fn();
vi.mock('@/lib/data-events', () => ({ emitHealthDataChange: () => emitted() }));

import { addQuestionsToNextVisit } from './addVisitQuestions';
import { mergeIntoVisitList } from './hrtQuestions';
import { addQuestion } from './visitQuestions';

const NOW = Date.parse('2026-12-22T10:00:00Z');
const min = 60_000;
const day = 86_400_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();
const Q = [{ id: 'pain:1', text: 'Could my period pain be endometriosis?' }];

function visits(appointments: unknown[]) {
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ appointments }) }) as unknown as typeof fetch;
}
const saved = () => upserts.map(u => ({ appointment_id: u.appointment_id, questions: JSON.parse(String(u.questions)) as Array<{ id: string; text: string; asked: boolean }> }));

describe('addQuestionsToNextVisit: the visit the Visits card shows', () => {
  beforeEach(() => {
    rows = []; readError = null; upsertError = null;
    upserts.length = 0; deletes.length = 0; emitted.mockClear(); localStorage.clear();
  });

  it('her visits could not be read (network): nothing saved, she is told', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch;
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: false, message: 'Could not reach your questions list. Check your connection and try again.' });
    expect(upserts).toHaveLength(0);
  });

  it('her visits could not be read (server error or junk): nothing saved to the unscheduled list', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as unknown as typeof fetch;
    expect((await addQuestionsToNextVisit('u1', Q, undefined, NOW)).ok).toBe(false);
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ error: 'x' }) }) as unknown as typeof fetch;
    expect((await addQuestionsToNextVisit('u1', Q, undefined, NOW)).ok).toBe(false);
    expect(upserts).toHaveLength(0);
  });

  it('a visit that started 10 minutes ago is still the one (Visits shows it as next)', async () => {
    visits([
      { id: 7, scheduled_at: at(-10 * min), status: 'scheduled', duration: 30 },
      { id: 8, scheduled_at: at(20 * day), status: 'scheduled' },
    ]);
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: true, added: 1, visit: expect.any(String) });
    expect(saved()[0].appointment_id).toBe('7');
  });

  it('cancelled and completed visits ahead are skipped; the list order from the server does not matter', async () => {
    visits([
      { id: 9, scheduled_at: at(9 * day), status: 'scheduled' },
      { id: 3, scheduled_at: at(1 * day), status: 'cancelled' },
      { id: 4, scheduled_at: at(2 * day), status: 'completed' },
      { id: 5, scheduled_at: at(4 * day), status: 'scheduled' },
    ]);
    await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(saved()[0].appointment_id).toBe('5');
  });

  it('no visit ahead: the unscheduled list, nothing deleted, no visit date', async () => {
    visits([{ id: 1, scheduled_at: at(-5 * day), status: 'completed' }]);
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: true, added: 1, visit: null });
    expect(saved()[0].appointment_id).toBe('unscheduled');
    expect(deletes).toHaveLength(0);
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it("a visit's first list starts with her own questions from the card (unscheduled, then not asked last time, device ticks kept), then clears the unscheduled list", async () => {
    visits([
      { id: 'past', scheduled_at: at(-20 * day), status: 'completed' },
      { id: 'next', scheduled_at: at(5 * day), status: 'scheduled' },
    ]);
    rows = [
      { appointment_id: 'unscheduled', questions: [{ id: 'own:a', text: 'Is my iron ok?', asked: false }, { id: 'own:b', text: 'Done one', asked: true }] },
      { appointment_id: 'past', questions: [{ id: 'v', text: 'Should I check vitamin D?', asked: false }, { id: 'w', text: 'Is my iron ok?', asked: false }] },
    ];
    localStorage.setItem('womanie_visit_prep_checked_u1', JSON.stringify({ 'earlier:v': true }));
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r.ok && r.added).toBe(1);
    expect(saved()).toEqual([{ appointment_id: 'next', questions: [
      { id: 'own:a', text: 'Is my iron ok?', asked: false },
      { id: 'earlier:v', text: 'Should I check vitamin D?', asked: true },
      { id: 'pain:1', text: 'Could my period pain be endometriosis?', asked: false },
    ] }]);
    expect(deletes).toEqual([[['user_id', 'u1'], ['appointment_id', 'unscheduled']]]);
  });

  it('a visit that already has a list: added to it, nothing carried, unscheduled list kept', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [
      { appointment_id: 'next', questions: [{ id: 'x', text: 'My saved one', asked: true }] },
      { appointment_id: 'unscheduled', questions: [{ id: 'own:a', text: 'Is my iron ok?', asked: false }] },
    ];
    await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(saved()[0].questions.map(q => q.text)).toEqual(['My saved one', 'Could my period pain be endometriosis?']);
    expect(saved()[0].questions[0].asked).toBe(true);
    expect(deletes).toHaveLength(0);
  });

  it('already on the list: nothing written', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [{ appointment_id: 'next', questions: [{ id: 'pain:1', text: Q[0].text, asked: false }] }];
    expect(await addQuestionsToNextVisit('u1', Q, undefined, NOW)).toMatchObject({ ok: true, added: 0 });
    expect(upserts).toHaveLength(0);
    expect(emitted).not.toHaveBeenCalled();
  });

  it('a failed list read or save is reported, never shown as added', async () => {
    visits([]);
    readError = new Error('down');
    expect(await addQuestionsToNextVisit('u1', Q, undefined, NOW)).toEqual({ ok: false, message: 'Could not reach your questions list. Check your connection and try again.' });
    readError = null;
    upsertError = new Error('down');
    expect(await addQuestionsToNextVisit('u1', Q, undefined, NOW)).toEqual({ ok: false, message: 'Could not save. Check your connection and try again.' });
    expect(emitted).not.toHaveBeenCalled();
  });

  it('the menopause and chat merges work through the same path', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    await addQuestionsToNextVisit('u1', [{ id: 'hrt:1', text: 'Is HRT right for me?' }], mergeIntoVisitList, NOW);
    await addQuestionsToNextVisit('u1', ['Is my ferritin low?'], (existing, [t]) => {
      const list = addQuestion(existing, t, NOW);
      return { list, added: list === existing ? 0 : 1 };
    }, NOW);
    expect(saved().map(s => [s.appointment_id, s.questions.map(q => q.text)])).toEqual([
      ['next', ['Is HRT right for me?']],
      ['next', ['Is my ferritin low?']],
    ]);
  });
});
