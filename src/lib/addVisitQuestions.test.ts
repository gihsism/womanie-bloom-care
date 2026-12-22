// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { appendVisitQuestions, parseAppendRequest } from '../../api/_lib/visit-questions-append';
import { memoryVisitQuestionsStore } from '../../api/_lib/visit-questions-memory-store';

// visit_questions rows for this test, as the browser reads them; the save
// goes to POST /api/me/visit-questions, served here by the real server
// merge on an in-memory copy of the same rows.
let rows: Array<{ appointment_id: string; questions: unknown }> = [];
let readError: unknown = null;
let saveFails = false;
let server = memoryVisitQuestionsStore();
const posts: Array<Record<string, unknown>> = [];
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
        Promise.resolve({ data: readError ? null : rows, error: readError }).then(ok, bad);
      return q;
    },
  },
}));
const emitted = vi.fn();
vi.mock('@/lib/data-events', () => ({ emitHealthDataChange: () => emitted() }));

import { addQuestionsToNextVisit, addedLine, LIST_FULL } from './addVisitQuestions';

const NOW = Date.parse('2026-12-22T10:00:00Z');
const min = 60_000;
const day = 86_400_000;
const at = (ms: number) => new Date(NOW + ms).toISOString();
const Q = [{ id: 'pain:1', text: 'Could my period pain be endometriosis?' }];

let seeded = false;
function visits(appointments: unknown[]) {
  globalThis.fetch = vi.fn(async (url: string, init?: { body?: string }) => {
    if (url === '/api/me/appointments') return { ok: true, json: async () => ({ appointments }) };
    if (url === '/api/me/visit-questions') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      posts.push(body);
      if (!seeded) { server = memoryVisitQuestionsStore(Object.fromEntries(rows.map(r => [r.appointment_id, r.questions]))); seeded = true; }
      if (saveFails) return { ok: false, json: async () => ({}) };
      const req = parseAppendRequest(body, NOW);
      if (!req) return { ok: false, json: async () => ({}) };
      const r = await appendVisitQuestions(server.store, 'u1', req, NOW);
      return { ok: r.ok, json: async () => r };
    }
    throw new Error(`unexpected ${url}`);
  }) as unknown as typeof fetch;
}
/** The lists as stored on the server after the save. */
const stored = (appt: string) => server.list(appt);
const textsOf = (appt: string) => (stored(appt) ?? []).map(q => q.text);

describe('addQuestionsToNextVisit: the visit the Visits card shows', () => {
  beforeEach(() => {
    rows = []; readError = null; saveFails = false; seeded = false; server = memoryVisitQuestionsStore();
    posts.length = 0; emitted.mockClear(); localStorage.clear();
  });

  it('her visits could not be read (network): nothing saved, she is told', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('offline')) as unknown as typeof fetch;
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: false, message: 'Could not reach your questions list. Check your connection and try again.' });
  });

  it('her visits could not be read (server error or junk): nothing saved to the unscheduled list', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as unknown as typeof fetch;
    expect((await addQuestionsToNextVisit('u1', Q, undefined, NOW)).ok).toBe(false);
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ error: 'x' }) }) as unknown as typeof fetch;
    expect((await addQuestionsToNextVisit('u1', Q, undefined, NOW)).ok).toBe(false);
    expect(posts).toHaveLength(0);
  });

  it('a visit that started 10 minutes ago is still the one (Visits shows it as next)', async () => {
    visits([
      { id: 7, scheduled_at: at(-10 * min), status: 'scheduled', duration: 30 },
      { id: 8, scheduled_at: at(20 * day), status: 'scheduled' },
    ]);
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: true, added: 1, full: 0, visit: expect.any(String) });
    expect(textsOf('7')).toEqual([Q[0].text]);
  });

  it('cancelled and completed visits ahead are skipped; the list order from the server does not matter', async () => {
    visits([
      { id: 9, scheduled_at: at(9 * day), status: 'scheduled' },
      { id: 3, scheduled_at: at(1 * day), status: 'cancelled' },
      { id: 4, scheduled_at: at(2 * day), status: 'completed' },
      { id: 5, scheduled_at: at(4 * day), status: 'scheduled' },
    ]);
    await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(posts[0].appointmentId).toBe('5');
    expect(textsOf('5')).toEqual([Q[0].text]);
  });

  it('no visit ahead: the unscheduled list, nothing moved, no visit date', async () => {
    visits([{ id: 1, scheduled_at: at(-5 * day), status: 'completed' }]);
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toEqual({ ok: true, added: 1, full: 0, visit: null });
    expect(textsOf('unscheduled')).toEqual([Q[0].text]);
    expect(posts[0].moveIds).toEqual([]);
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it("a visit's first list starts with her own questions from the card (unscheduled, then not asked last time, device ticks kept); they leave the unscheduled list", async () => {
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
    expect(stored('next')).toEqual([
      { id: 'own:a', text: 'Is my iron ok?', asked: false },
      { id: 'earlier:v', text: 'Should I check vitamin D?', asked: true },
      { id: 'pain:1', text: 'Could my period pain be endometriosis?', asked: false },
    ]);
    expect(posts[0].moveIds).toEqual(['own:a', 'own:b']);
    // What landed leaves, and so does the one she ticked as asked (as before the server move),
    // so the unscheduled list is gone and hidden asked rows never count toward the cap.
    expect(stored('unscheduled')).toBeNull();
    expect(stored('past')).not.toBeNull();
  });

  it('a visit that already has a list: added to it, nothing carried, unscheduled list kept', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [
      { appointment_id: 'next', questions: [{ id: 'x', text: 'My saved one', asked: true }] },
      { appointment_id: 'unscheduled', questions: [{ id: 'own:a', text: 'Is my iron ok?', asked: false }] },
    ];
    await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(textsOf('next')).toEqual(['My saved one', 'Could my period pain be endometriosis?']);
    expect(stored('next')?.[0].asked).toBe(true);
    expect(textsOf('unscheduled')).toEqual(['Is my iron ok?']);
  });

  it('already on the list (any case): nothing written, "already" line', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [{ appointment_id: 'next', questions: [{ id: 'other', text: Q[0].text.toUpperCase(), asked: false }] }];
    const r = await addQuestionsToNextVisit('u1', Q, undefined, NOW);
    expect(r).toMatchObject({ ok: true, added: 0, full: 0 });
    expect(server.stats.updates + server.stats.creates).toBe(0);
    expect(emitted).not.toHaveBeenCalled();
    expect(addedLine(0, null, 0)).toBe('These questions are already in your Questions to bring.');
  });

  it('a full list says so, not "already on your list"', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [{ appointment_id: 'next', questions: Array.from({ length: 20 }, (_, i) => ({ id: `q${i}`, text: `Question ${i}`, asked: false })) }];
    const r = await addQuestionsToNextVisit('u1', ['Is my ferritin low?'], undefined, NOW);
    expect(r).toMatchObject({ ok: true, added: 0, full: 1 });
    if (!r.ok) throw new Error('unreachable');
    expect(addedLine(r.added, r.visit, r.full)).toBe(LIST_FULL);
    expect(LIST_FULL).toMatch(/full \(20 questions\)/);
    expect(addedLine(1, null, 2)).toBe(`Added 1 question to Questions to bring. 2 more did not fit: ${LIST_FULL}`);
    expect(textsOf('next')).toHaveLength(20);
  });

  it('a failed list read or save is reported, never shown as added', async () => {
    visits([]);
    readError = new Error('down');
    expect(await addQuestionsToNextVisit('u1', Q, undefined, NOW)).toEqual({ ok: false, message: 'Could not reach your questions list. Check your connection and try again.' });
    readError = null;
    saveFails = true;
    expect(await addQuestionsToNextVisit('u1', Q, undefined, NOW)).toEqual({ ok: false, message: 'Could not save. Check your connection and try again.' });
    expect(emitted).not.toHaveBeenCalled();
  });

  it('the menopause (same id left alone) and chat (her own wording) saves work through the same path', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    await addQuestionsToNextVisit('u1', [{ id: 'hrt:1', text: 'Is HRT right for me?' }], { sameId: 'skip' }, NOW);
    await addQuestionsToNextVisit('u1', [{ id: 'hrt:1', text: 'Reworded' }], { sameId: 'skip' }, NOW);
    await addQuestionsToNextVisit('u1', ['  Is my   ferritin low? '], undefined, NOW);
    expect(stored('next')).toEqual([
      { id: 'hrt:1', text: 'Is HRT right for me?', asked: false },
      { id: `own:${NOW.toString(36)}`, text: 'Is my ferritin low?', asked: false },
    ]);
  });

  it('two cards saving at the same moment: both questions are kept', async () => {
    visits([{ id: 'next', scheduled_at: at(5 * day), status: 'scheduled' }]);
    rows = [{ appointment_id: 'next', questions: [] }];
    await Promise.all([
      addQuestionsToNextVisit('u1', [{ id: 'pain:1', text: 'Pain' }], undefined, NOW),
      addQuestionsToNextVisit('u1', [{ id: 'pms:1', text: 'PMS' }], undefined, NOW),
    ]);
    expect(textsOf('next').sort()).toEqual(['PMS', 'Pain']);
  });
});
