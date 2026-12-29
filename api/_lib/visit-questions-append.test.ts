import { describe, it, expect, vi } from 'vitest';
import {
  appendVisitQuestions, mergeQuestions, neonVisitQuestionsStore, parseAppendRequest, MAX_QUESTIONS,
  unscheduledAfterMove, type StoredQuestion,
} from './visit-questions-append';
import { memoryVisitQuestionsStore } from './visit-questions-memory-store';

const NOW = Date.parse('2026-12-22T10:00:00Z');
const q = (id: string, text: string, asked = false): StoredQuestion => ({ id, text, asked });
const texts = (l: StoredQuestion[] | null) => (l ?? []).map(x => x.text);

describe('two saves at the same moment', () => {
  it('two concurrent appends to the same list both survive (the second merges again)', async () => {
    const m = memoryVisitQuestionsStore({ v1: [q('a', 'Saved earlier')] });
    // Both saves read the list before either writes: the lost-update moment.
    let waiting = 0;
    let release!: () => void;
    const bothRead = new Promise<void>(r => { release = r; });
    m.hooks.afterRead = async () => {
      if (++waiting === 2) release();
      if (waiting <= 2) await bothRead;
    };
    const [r1, r2] = await Promise.all([
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'own:1', text: 'From the phone' }] }, NOW),
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'own:2', text: 'From the laptop' }] }, NOW),
    ]);
    expect(r1.ok && r2.ok).toBe(true);
    expect(texts(m.list('v1'))).toEqual(['Saved earlier', 'From the phone', 'From the laptop']);
    expect(m.stats.failedUpdates).toBe(1);
  });

  it("two first saves to a visit with no list yet: the one that loses the create is added to the winner's list", async () => {
    const m = memoryVisitQuestionsStore({});
    let waiting = 0;
    let release!: () => void;
    const bothRead = new Promise<void>(r => { release = r; });
    m.hooks.afterRead = async () => {
      if (++waiting === 2) release();
      if (waiting <= 2) await bothRead;
    };
    await Promise.all([
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'pain:1', text: 'Pain question' }] }, NOW),
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'hrt:1', text: 'HRT question' }] }, NOW),
    ]);
    expect(texts(m.list('v1')).sort()).toEqual(['HRT question', 'Pain question']);
    expect(m.stats.failedCreates).toBe(1);
  });

  it('gives up with a conflict (nothing half-written) if the list keeps changing', async () => {
    const m = memoryVisitQuestionsStore({ v1: [q('a', 'A')] });
    let n = 0;
    m.hooks.afterRead = async () => {
      // Someone else saves after every read.
      await appendVisitQuestionsRaw(m, `other ${n++}`);
    };
    async function appendVisitQuestionsRaw(mm: typeof m, text: string) {
      const hook = mm.hooks.afterRead;
      mm.hooks.afterRead = undefined;
      await appendVisitQuestions(mm.store, 'u1', { appointmentId: 'v1', items: [{ id: `x:${text}`, text }] }, NOW);
      mm.hooks.afterRead = hook;
    }
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'mine', text: 'Mine' }] }, NOW);
    expect(r).toEqual({ ok: false, error: 'conflict' });
    expect(texts(m.list('v1'))).not.toContain('Mine');
    expect(texts(m.list('v1'))[0]).toBe('A');
  });
});

describe('moving the unscheduled list to a visit', () => {
  it('keeps a question added to the unscheduled list in the middle of the move', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')] });
    // Between reading the visit (no list yet) and creating it, another tab
    // adds a question to the unscheduled list.
    m.hooks.afterRead = async (appt) => {
      if (appt !== 'v1') return;
      m.hooks.afterRead = undefined;
      await appendVisitQuestions(m.store, 'u1', { appointmentId: 'unscheduled', items: [{ id: 'own:b', text: 'Added in another tab' }] }, NOW);
    };
    const r = await appendVisitQuestions(m.store, 'u1', {
      appointmentId: 'v1',
      seed: [q('own:a', 'Is my iron ok?')],
      moveIds: ['own:a'],
      items: [{ id: 'pain:1', text: 'Could it be endometriosis?' }],
    }, NOW);
    expect(r).toMatchObject({ ok: true, added: 1, created: true });
    expect(texts(m.list('v1'))).toEqual(['Is my iron ok?', 'Could it be endometriosis?']);
    expect(texts(m.list('unscheduled'))).toEqual(['Added in another tab']);
  });

  it('on a move, questions already ticked as asked leave the unscheduled list too (they never count toward the cap)', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?'), q('own:old', 'Asked last time', true)] });
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'], items: [{ id: 'p', text: 'New' }] }, NOW);
    expect(texts(m.list('v1'))).toEqual(['Is my iron ok?', 'New']);
    expect(m.list('unscheduled')).toBeNull();
  });

  it('everything moved: the unscheduled list is gone; a visit that already has a list moves nothing', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')], v2: [q('x', 'Saved')] });
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v2', seed: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'], items: [{ id: 'p', text: 'New' }] }, NOW);
    expect(texts(m.list('v2'))).toEqual(['Saved', 'New']);
    expect(texts(m.list('unscheduled'))).toEqual(['Is my iron ok?']);
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'], items: [{ id: 'p', text: 'New' }] }, NOW);
    expect(m.list('unscheduled')).toBeNull();
  });

  it('nothing new to add: no list is created and nothing moves (unless the card saves its list)', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')] });
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'], items: [{ id: 'z', text: 'IS MY IRON OK?' }] }, NOW);
    expect(r).toMatchObject({ ok: true, added: 0, changed: false, created: false });
    expect(m.list('v1')).toBeNull();
    expect(m.list('unscheduled')).not.toBeNull();
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?', true)], saveSeed: true, moveIds: ['own:a'], items: [] }, NOW);
    expect(m.list('v1')).toEqual([q('own:a', 'Is my iron ok?', true)]);
    expect(m.list('unscheduled')).toBeNull();
  });
});

describe('merge rules', () => {
  it('dedupes case-insensitively (and on spacing), keeps order', () => {
    const r = mergeQuestions([q('a', 'Is my iron OK?')], [
      { id: 'b', text: '  is my  iron ok? ' },
      { id: 'c', text: 'Second' },
      { id: 'd', text: 'SECOND' },
      { id: 'e', text: 'Third' },
    ]);
    expect(texts(r.list)).toEqual(['Is my iron OK?', 'Second', 'Third']);
    expect(r).toMatchObject({ added: 2, full: 0, changed: true });
  });

  it('same id: reworded by default (tick kept), left alone with skip', () => {
    expect(mergeQuestions([q('pain:1', 'Old wording', true)], [{ id: 'pain:1', text: 'New wording' }]).list)
      .toEqual([q('pain:1', 'New wording', true)]);
    expect(mergeQuestions([q('hrt:1', 'Old wording')], [{ id: 'hrt:1', text: 'New wording' }], 'skip'))
      .toMatchObject({ list: [q('hrt:1', 'Old wording')], changed: false, added: 0 });
  });

  it('full list: counted as full, not as a duplicate, and nothing is written', async () => {
    const twenty = Array.from({ length: MAX_QUESTIONS }, (_, i) => q(`q${i}`, `Question ${i}`));
    const m = memoryVisitQuestionsStore({ v1: twenty });
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'n', text: 'One more' }, { id: 'd', text: 'question 3' }] }, NOW);
    expect(r).toMatchObject({ ok: true, added: 0, full: 1, changed: false });
    expect(m.stats.updates).toBe(0);
    const part = mergeQuestions(twenty.slice(0, 19), [{ id: 'n1', text: 'Fits' }, { id: 'n2', text: 'Does not' }]);
    expect(part).toMatchObject({ added: 1, full: 1 });
    expect(part.list).toHaveLength(MAX_QUESTIONS);
  });
});

describe('request validation', () => {
  it('accepts a well-formed body and gives her own question an own: id', () => {
    expect(parseAppendRequest({ appointmentId: 'v1', items: [{ text: 'Hi' }] }, NOW))
      .toEqual({ appointmentId: 'v1', items: [{ id: `own:${NOW.toString(36)}`, text: 'Hi', asked: false }], seed: [], saveSeed: false, moveIds: [], sameId: 'reword', ops: [] });
  });
  it('rejects junk', () => {
    for (const b of [null, [], {}, { appointmentId: '' }, { appointmentId: 'v', items: 'x' }, { appointmentId: 'v', items: [{ text: 5 }] },
      { appointmentId: 'v', items: Array.from({ length: 21 }, () => ({ text: 'a' })) }, { appointmentId: 'v', moveIds: [1] }, { appointmentId: 'v', sameId: 'drop' }]) {
      expect(parseAppendRequest(b)).toBeNull();
    }
  });
});

describe('the SQL store', () => {
  it('writes only at the version read (xmin), always for the given user', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ version: '42', questions: [] }]).mockResolvedValueOnce([]);
    const s = neonVisitQuestionsStore({ query });
    expect(await s.read('u1', 'v1')).toEqual({ version: '42', questions: [] });
    expect(await s.update('u1', 'v1', '42', [q('a', 'A')], [], 'now')).toBe(false);
    const [sql, params] = query.mock.calls[1];
    expect(sql).toMatch(/WHERE user_id = \$1 AND appointment_id = \$2 AND xmin::text = \$3/);
    expect(params.slice(0, 3)).toEqual(['u1', 'v1', '42']);
  });

  it('creates and moves in one statement, removing only the moved ids, then drops an empty unscheduled row', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ created: 1, moved: 1 }]).mockResolvedValueOnce([]);
    const s = neonVisitQuestionsStore({ query });
    expect(await s.create('u1', 'v1', [q('own:a', 'A')], ['own:a'], 'now')).toBe(true);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/ON CONFLICT \(user_id, appointment_id\) DO NOTHING/);
    expect(sql).toMatch(/EXISTS \(SELECT 1 FROM ins\)/);
    expect(sql).toMatch(/COALESCE\(e->>'id', ''\) = ANY\(\$5::text\[\]\)\s+AND \(COALESCE\(e->>'id', ''\) = ANY\(\$7::text\[\]\)/);
    expect(params).toEqual(['u1', 'v1', JSON.stringify([q('own:a', 'A')]), 'now', ['own:a'], 'unscheduled', ['own:a'], ['a']]);
    expect(query.mock.calls[1][0]).toMatch(/DELETE FROM visit_questions[\s\S]*questions = '\[\]'::jsonb/);
  });

  it('a create that lost the race reports false and deletes nothing', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ created: 0, moved: 0 }]);
    const s = neonVisitQuestionsStore({ query });
    expect(await s.create('u1', 'v1', [], ['own:a'], 'now')).toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

const noPause = async () => {};
const together = (m: ReturnType<typeof memoryVisitQuestionsStore>) => {
  // The next two reads both happen before either write.
  let waiting = 0;
  let release!: () => void;
  const bothRead = new Promise<void>(r => { release = r; });
  m.hooks.afterRead = async () => {
    if (++waiting === 2) release();
    if (waiting <= 2) await bothRead;
  };
};

describe('edits by id (tick, untick, remove, reword)', () => {
  it('append in tab A while tab B ticks and removes: both survive', async () => {
    const m = memoryVisitQuestionsStore({ v1: [q('a', 'A'), q('b', 'B')] });
    together(m);
    const [ra, rb] = await Promise.all([
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'own:n', text: 'New from A' }] }, NOW, noPause),
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [], ops: [{ op: 'tick', id: 'a' }, { op: 'remove', id: 'b' }] }, NOW, noPause),
    ]);
    expect(ra.ok && rb.ok).toBe(true);
    expect(m.list('v1')).toEqual([q('a', 'A', true), q('own:n', 'New from A')]);
    expect(m.stats.failedUpdates).toBe(1);
  });

  it('untick and reword; a reword onto another question\'s text and an id not on the list change nothing', async () => {
    const m = memoryVisitQuestionsStore({ v1: [q('a', 'A', true), q('b', 'B')] });
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [], ops: [
      { op: 'untick', id: 'a' }, { op: 'reword', id: 'a', text: '  A, reworded ' }, { op: 'reword', id: 'b', text: 'a, REWORDED' },
      { op: 'tick', id: 'gone' }, { op: 'remove', id: 'gone' },
    ] }, NOW, noPause);
    expect(r).toMatchObject({ ok: true, exists: true, changed: true });
    expect(m.list('v1')).toEqual([q('a', 'A, reworded'), q('b', 'B')]);
  });

  it('an edit to a list that no longer exists does not recreate it', async () => {
    const m = memoryVisitQuestionsStore({});
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [], ops: [{ op: 'tick', id: 'a' }] }, NOW, noPause);
    expect(r).toMatchObject({ ok: true, exists: false, changed: false, list: [] });
    expect(m.list('v1')).toBeNull();
  });

  it('removing a question that was just moved to the visit does not bring it back', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')] });
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?')], saveSeed: true, moveIds: ['own:a'], items: [] }, NOW, noPause);
    expect(m.list('unscheduled')).toBeNull();
    // A tab that still shows the unscheduled list removes it there: nothing comes back.
    const stale = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'unscheduled', items: [], ops: [{ op: 'remove', id: 'own:a' }] }, NOW, noPause);
    expect(stale).toMatchObject({ ok: true, exists: false });
    expect(m.list('unscheduled')).toBeNull();
    // Removed from the visit's list: gone from both.
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [], ops: [{ op: 'remove', id: 'own:a' }] }, NOW, noPause);
    expect(m.list('v1')).toEqual([]);
    expect(m.list('unscheduled')).toBeNull();
  });
});

describe('moving: only what landed on the visit list leaves the unscheduled list', () => {
  it('visit list already saved by another tab: the copied questions merged into it still leave the unscheduled list', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?'), q('own:b', 'B')], v1: [q('x', 'From the other tab')] });
    const r = await appendVisitQuestions(m.store, 'u1', {
      appointmentId: 'v1', seed: [q('own:a', 'Is my iron ok?')], items: [q('own:a', 'Is my iron ok?')], saveSeed: true, moveIds: ['own:a'], sameId: 'skip',
    }, NOW, noPause);
    expect(r).toMatchObject({ ok: true, created: false, added: 1 });
    expect(texts(m.list('v1'))).toEqual(['From the other tab', 'Is my iron ok?']);
    expect(texts(m.list('unscheduled'))).toEqual(['B']);
  });

  it('a copied question already on the visit list under another id (same text) also leaves', async () => {
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')], v1: [q('x', 'IS MY IRON OK?')] });
    await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'] }, NOW, noPause);
    expect(texts(m.list('v1'))).toEqual(['IS MY IRON OK?']);
    expect(m.list('unscheduled')).toBeNull();
  });

  it('a copied question that did not fit (list full) stays on the unscheduled list', async () => {
    const twenty = Array.from({ length: MAX_QUESTIONS }, (_, i) => q(`q${i}`, `Question ${i}`));
    const m = memoryVisitQuestionsStore({ unscheduled: [q('own:a', 'Is my iron ok?')], v1: twenty });
    const r = await appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [q('own:a', 'Is my iron ok?')], moveIds: ['own:a'] }, NOW, noPause);
    expect(r).toMatchObject({ ok: true, full: 1, added: 0 });
    expect(texts(m.list('unscheduled'))).toEqual(['Is my iron ok?']);
    // Same on a first list: the seed is capped, so the overflow is not moved.
    const m2 = memoryVisitQuestionsStore({ unscheduled: [...twenty, q('own:z', 'Twenty-first')] });
    await appendVisitQuestions(m2.store, 'u1', { appointmentId: 'v2', seed: [...twenty, q('own:z', 'Twenty-first')], saveSeed: true, moveIds: [...twenty.map(x => x.id), 'own:z'], items: [] }, NOW, noPause);
    expect(m2.list('v2')).toHaveLength(MAX_QUESTIONS);
    expect(texts(m2.list('unscheduled'))).toEqual(['Twenty-first']);
  });
});

describe('retries', () => {
  it('pauses (jitter) between attempts, not before the first', async () => {
    const m = memoryVisitQuestionsStore({ v1: [] });
    together(m);
    const pause = vi.fn(async () => {});
    await Promise.all([
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'a', text: 'A' }] }, NOW, pause),
      appendVisitQuestions(m.store, 'u1', { appointmentId: 'v1', items: [{ id: 'b', text: 'B' }] }, NOW, pause),
    ]);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(texts(m.list('v1'))).toEqual(['A', 'B']);
  });
});

describe('MOVED_CTE and unscheduledAfterMove agree', () => {
  // unscheduledAfterMove is the JS twin of MOVED_CTE's WHERE, used by the
  // in-memory store above and the local browser suite's fake API. The SQL
  // cannot call it, so the predicate is pinned here: if this fails, you
  // changed the SQL. Change unscheduledAfterMove the same way, add a case
  // below, then update the pinned text.
  const PINNED = `WHERE NOT (
    (COALESCE(e->>'id', '') = ANY($6::text[])
     AND (COALESCE(e->>'id', '') = ANY($7::text[])
          OR regexp_replace(lower(btrim(COALESCE(e->>'text', ''))), '\\s+', ' ', 'g') = ANY($8::text[])))
    OR e->>'asked' = 'true'
  )`;
  const squash = (t: string) => t.replace(/--[^\n]*\n/g, '\n').replace(/\s+/g, ' ').trim();

  it('the SQL predicate is the one unscheduledAfterMove mirrors', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ updated: 1, moved: 0 }]);
    await neonVisitQuestionsStore({ query }).update('u1', 'v1', '1', [q('a', 'A')], ['a'], 'now');
    const sql = squash(String(query.mock.calls[0][0]));
    expect(sql).toContain(squash(PINNED));
    expect(sql).toContain("COALESCE(( SELECT jsonb_agg(e ORDER BY n)");
  });

  it('removes moved ids that landed (same id, or same text ignoring case and spacing) and every asked one', () => {
    const list = [q('own:a', 'Ask about iron'), q('new-id', 'Is my TSH ok?')];
    const un = [
      { id: 'own:a', text: 'Ask about iron', asked: false },        // moved, same id: leaves
      { id: 'old-b', text: '  is my   TSH OK?', asked: false },      // moved, same text: leaves
      { id: 'old-c', text: 'Not on the visit list', asked: false },  // moved, did not land: stays
      { id: 'old-d', text: 'Ask about iron', asked: false },         // landed text but not moved: stays
      { id: 'old-e', text: 'Already asked', asked: true },           // asked: leaves
      { id: 'old-f', text: 'Asked, stored as text', asked: 'true' }, // e->>'asked' = 'true' too: leaves
      'not an object',                                               // no id/text: stays
    ];
    const kept = unscheduledAfterMove(un, list, ['own:a', 'old-b', 'old-c']);
    expect(kept).toEqual([un[2], un[3], un[6]]);
    // Stored as a JSON string (ARRAY_OF): same answer.
    expect(unscheduledAfterMove(JSON.stringify(un), list, ['own:a', 'old-b', 'old-c'])).toEqual([un[2], un[3], un[6]]);
  });

  it('without moved ids nothing is taken off (the SQL does not run)', () => {
    const un = [{ id: 'x', text: 'X', asked: true }];
    expect(unscheduledAfterMove(un, [q('x', 'X')], [])).toEqual(un);
    expect(unscheduledAfterMove('not json', [], ['x'])).toEqual([]);
  });
});
