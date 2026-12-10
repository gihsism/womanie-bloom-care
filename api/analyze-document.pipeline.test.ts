import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Drives the whole analysis pipeline past the Claude call, to pin down
// how replies are parsed, cached, and written (audit #5, #6, #14).

type Stmt = { __sql: string; params: unknown[] };
const query = vi.fn();
const transaction = vi.fn();
const tag = (strings: TemplateStringsArray, ...values: unknown[]): Stmt => ({ __sql: strings.join('?'), params: values });
vi.mock('@neondatabase/serverless', () => ({ neon: () => Object.assign(tag, { query, transaction }) }));
vi.mock('./_lib/auth.js', () => ({ getAuthUser: vi.fn() }));
vi.mock('./_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('./_lib/ratelimit.js', () => ({ checkAndConsume: vi.fn(async () => ({ ok: true, remaining: 1, limit: 25, retryInSec: 0 })) }));
vi.mock('./_lib/blob-read.js', () => ({ readBlobBuffer: vi.fn(async () => new Uint8Array([37, 80, 68, 70])) }));
const replies: Array<string | Error> = [];
const callAnthropicWithRetry = vi.fn(async () => {
  const next = replies.shift();
  if (next instanceof Error) throw next;
  return { json: async () => ({ content: [{ type: 'text', text: next ?? '' }] }) } as unknown as Response;
});
vi.mock('./_lib/anthropic.js', () => ({
  callAnthropicWithRetry: (...a: unknown[]) => (callAnthropicWithRetry as (...x: unknown[]) => unknown)(...a),
  SONNET_MODEL: 'm',
  SONNET_NO_THINKING: {},
  replyText: (d: { content?: Array<{ type: string; text?: string }> }) => d.content?.find(b => b.type === 'text')?.text,
}));

import handler, { tryParseAnalysisJson, failureReasonFor } from './analyze-document.js';
import { getAuthUser } from './_lib/auth.js';

const USER = { id: 'user_1', email: 'a@test.com', sessionId: 's1' };
let cachedText: string | null = null;

function mockRes() {
  const r = { _status: 200, _body: null as unknown } as unknown as VercelResponse & { _status: number; _body: unknown };
  Object.assign(r, { setHeader: vi.fn(), end: vi.fn() });
  r.status = ((c: number) => { r._status = c; return r; }) as VercelResponse['status'];
  r.json = ((d: unknown) => { r._body = d; return r; }) as VercelResponse['json'];
  return r;
}
const req = () => ({
  method: 'POST', headers: {}, body: { documentId: 'doc_1', userId: USER.id },
}) as unknown as VercelRequest;

const GOOD = JSON.stringify({
  name: 'Blood test', category: 'lab_results', summary: 'All fine.',
  extracted_data: [
    { data_type: 'lab_result', title: 'Ferritin', value: '45', unit: 'ug/L', reference_range: '15-150', status: 'normal' },
    null,
    'stray text',
    { data_type: 'lab_result', title: 'TSH', value: '2.1', unit: 'mU/L', reference_range: '0.4-4', status: 'normal' },
  ],
});

const sqlCalls = () => query.mock.calls.map(c => String(c[0]));
const cacheWrites = () => query.mock.calls.filter(c => /INSERT INTO llm_cache/.test(String(c[0])));

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = 'k';
  replies.length = 0;
  cachedText = null;
  callAnthropicWithRetry.mockClear();
  transaction.mockReset();
  transaction.mockResolvedValue([]);
  query.mockReset();
  query.mockImplementation((text: string, params: unknown[] = []) => {
    const stmt: Stmt = { __sql: text, params };
    let rows: unknown[] = [];
    if (/FROM health_documents/.test(text)) {
      rows = [{ file_path: `https://s.public.blob.vercel-storage.com/${USER.id}/1-lab.pdf`, file_name: 'lab.pdf', mime_type: 'application/pdf' }];
    } else if (/FROM llm_cache/.test(text) && cachedText) {
      rows = [{ response_text: cachedText }];
    }
    return Object.assign(Promise.resolve(rows), stmt);
  });
  vi.mocked(getAuthUser).mockResolvedValue(USER);
});

describe('tryParseAnalysisJson', () => {
  it('accepts an object, fenced or wrapped in prose', () => {
    expect(tryParseAnalysisJson('{"a":1}')).toEqual({ a: 1 });
    expect(tryParseAnalysisJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(tryParseAnalysisJson('Here you go: {"a":1} hope it helps')).toEqual({ a: 1 });
  });
  it('rejects valid JSON of the wrong shape and non-strings', () => {
    for (const bad of ['[]', 'null', '42', '"text"', '', 'not json', undefined, null, 5]) {
      expect(tryParseAnalysisJson(bad)).toBeNull();
    }
  });
});

describe('analyze-document writes (audit #5 orphans, #6 batching)', () => {
  it('writes the analysis row, all values in one INSERT and the flip in ONE transaction', async () => {
    replies.push(GOOD);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(200);
    expect(transaction).toHaveBeenCalledTimes(1);
    const stmts = transaction.mock.calls[0][0] as Stmt[];
    const texts = stmts.map(s => s.__sql);
    expect(texts[0]).toMatch(/INSERT INTO document_analyses/);
    expect(texts[1]).toMatch(/INSERT INTO medical_extracted_data/);
    expect(texts.slice(2).join('\n')).toMatch(/is_current = TRUE/);
    expect(texts.slice(2).join('\n')).toMatch(/UPDATE health_documents/);
    // One multi-row INSERT carrying both real results; null / string items skipped.
    expect(stmts[1].params).toHaveLength(2 * 12);
    // The analysis id is the same in the row, its values and the flip.
    const analysisId = stmts[0].params[0];
    expect(typeof analysisId).toBe('string');
    expect(stmts[1].params[2]).toBe(analysisId);
    expect((res._body as { analysis_id: string }).analysis_id).toBe(analysisId);
  });

  it('every analysis-table write goes into the transaction, so a failed one leaves no orphan row', async () => {
    replies.push(GOOD);
    transaction.mockRejectedValueOnce(new Error('timeout'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    const inTxn = new Set(transaction.mock.calls[0][0] as unknown[]);
    const built = query.mock.results
      .filter((_, i) => /INTO document_analyses|INTO medical_extracted_data/.test(String(query.mock.calls[i][0])))
      .map(r => r.value);
    expect(built).toHaveLength(2);
    for (const stmt of built) expect(inTxn.has(stmt)).toBe(true);
  });
});

describe('analyze-document malformed replies (audit #14)', () => {
  it('caches a reply only after it parses', async () => {
    replies.push(GOOD);
    await handler(req(), mockRes());
    expect(cacheWrites()).toHaveLength(1);
    expect(cacheWrites()[0][1][1]).toBe(GOOD);
  });

  it('never caches a malformed reply; a failed repair gives 502 parse_failed', async () => {
    replies.push('Sorry, I cannot read this.', 'still not json');
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
    expect((res._body as { error: string }).error).toBe('parse_failed');
    expect(cacheWrites()).toHaveLength(0);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('valid JSON of the wrong shape (an array) is a parse failure, not an empty analysis', async () => {
    replies.push('[1,2,3]', '[]');
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('a repaired reply is cached and saved', async () => {
    replies.push('oops', GOOD);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(200);
    expect(cacheWrites()).toHaveLength(1);
    expect(cacheWrites()[0][1][1]).toBe(GOOD);
  });

  it('a repair call that errors is still a 502 parse_failed, not a 500', async () => {
    replies.push('oops', new Error('upstream 400'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
    expect((res._body as { error: string }).error).toBe('parse_failed');
  });

  it('a malformed reply already in llm_cache is deleted, so the next retry asks Claude afresh', async () => {
    cachedText = 'garbage from an older run';
    replies.push('still garbage');
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
    expect(sqlCalls().some(s => /DELETE FROM llm_cache/.test(s))).toBe(true);
  });
});

describe('analyze-document failure state for the card (audit #20 follow-up)', () => {
  const failureWrites = () => query.mock.calls.filter(c => /INSERT INTO pending_jobs/.test(String(c[0])));
  const clears = () => query.mock.calls.filter(c => /UPDATE pending_jobs SET last_error = NULL/.test(String(c[0])));

  it('a reply that cannot be parsed stores "unreadable" on her own document only', async () => {
    replies.push('Sorry, I cannot read this.', 'still not json');
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
    expect(failureWrites()).toHaveLength(1);
    const [text, params] = failureWrites()[0] as [string, unknown[]];
    // Owner-checked: the row is read from health_documents by id AND owner.
    expect(text).toMatch(/FROM health_documents WHERE id = \$1 AND user_id = \$2/);
    // Keeps the self-heal ledger's attempts/status; only the reason moves.
    expect(text).toMatch(/DO UPDATE SET last_error = EXCLUDED\.last_error, updated_at = now\(\)/);
    expect(params).toEqual(['doc_1', USER.id, 'unreadable']);
  });

  it('a busy AI service stores "busy"; the reply stays a generic 500', async () => {
    replies.push(new Error('AI request failed: 529'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    expect(callAnthropicWithRetry).toHaveBeenCalledTimes(1);
    expect((res._body as { error: string }).error).toBe('Analysis failed. Please try again.');
    expect(failureWrites().map(c => (c[1] as unknown[])[2])).toEqual(['busy']);
  });

  it('a failed save stores the generic "error" reason, never the raw error text', async () => {
    replies.push(GOOD);
    transaction.mockRejectedValueOnce(new Error('connection reset by peer at 10.0.0.1'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    expect(callAnthropicWithRetry).toHaveBeenCalledTimes(1);
    expect(failureWrites().map(c => (c[1] as unknown[])[2])).toEqual(['error']);
  });

  it('a retry clears the stored failure when it starts, and a success records none', async () => {
    replies.push(GOOD);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(200);
    expect(clears()).toHaveLength(1);
    expect(clears()[0][1]).toEqual(['doc_1', USER.id]);
    // Cleared only after the ownership check, before the AI call.
    const order = sqlCalls();
    const docCheck = order.findIndex(s => /SELECT file_path/.test(s));
    expect(docCheck).toBeGreaterThanOrEqual(0);
    expect(order.findIndex(s => /SET last_error = NULL/.test(s))).toBeGreaterThan(docCheck);
    expect(failureWrites()).toHaveLength(0);
  });

  it('a document that is not hers records nothing and clears nothing', async () => {
    query.mockImplementation((text: string) => Object.assign(Promise.resolve([]), { __sql: text, params: [] }));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(404);
    expect(failureWrites()).toHaveLength(0);
    expect(clears()).toHaveLength(0);
  });

  it('hitting the daily limit stores "limit" for her document', async () => {
    const { checkAndConsume } = await import('./_lib/ratelimit.js');
    vi.mocked(checkAndConsume).mockResolvedValueOnce({ ok: false, remaining: 0, limit: 25, retryInSec: 600 } as never);
    const prev = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgres://test';
    const res = mockRes();
    await handler(req(), res);
    process.env.DATABASE_URL = prev;
    expect(res._status).toBe(429);
    expect(failureWrites().map(c => c[1])).toEqual([['doc_1', USER.id, 'limit']]);
  });

  it('recording the failure is best effort: a database error never changes the reply', async () => {
    replies.push('nope', 'nope');
    const base = query.getMockImplementation()!;
    query.mockImplementation((text: string, params: unknown[] = []) =>
      /INSERT INTO pending_jobs/.test(text) ? Promise.reject(new Error('db down')) : base(text, params));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(502);
  });
});

describe('analyze-document PDF/image path failures', () => {
  const aiTexts = () => (callAnthropicWithRetry.mock.calls as unknown[][]).map(c => JSON.stringify(c[1]));

  it('an AI failure on the PDF path makes no second AI call on placeholder text', async () => {
    // A second reply is queued: before the fix the swallowed error fell
    // through to the text path, which would have used it and saved it.
    replies.push(new Error('AI request failed: 503'), GOOD);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    expect(callAnthropicWithRetry).toHaveBeenCalledTimes(1);
    expect(aiTexts().some(t => /No text could be extracted/.test(t))).toBe(false);
    expect(transaction).not.toHaveBeenCalled();
    const failure = query.mock.calls.find(c => /INSERT INTO pending_jobs/.test(String(c[0])));
    expect(failure?.[1]).toEqual(['doc_1', USER.id, 'busy']);
  });

  it('a failed save on the PDF path is not retried as a text analysis', async () => {
    replies.push(GOOD, GOOD);
    transaction.mockRejectedValueOnce(new Error('timeout'));
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(500);
    expect(callAnthropicWithRetry).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('a file that cannot be downloaded still falls back to the text path once', async () => {
    const { readBlobBuffer } = await import('./_lib/blob-read.js');
    vi.mocked(readBlobBuffer).mockRejectedValueOnce(new Error('blob 404'));
    replies.push(GOOD);
    const res = mockRes();
    await handler(req(), res);
    expect(res._status).toBe(200);
    expect(callAnthropicWithRetry).toHaveBeenCalledTimes(1);
    expect(aiTexts()[0]).toMatch(/No text could be extracted/);
  });
});

describe('failureReasonFor', () => {
  it('maps exhausted AI retries to busy, a rejected file to unreadable, the rest to error', () => {
    expect(failureReasonFor(new Error('AI request failed: 429'))).toBe('busy');
    expect(failureReasonFor(new Error('AI request failed: 503'))).toBe('busy');
    expect(failureReasonFor(new Error('AI request failed: 400'))).toBe('unreadable');
    expect(failureReasonFor(new Error('AI request failed: 413'))).toBe('unreadable');
    expect(failureReasonFor(new Error('AI request failed: 401'))).toBe('error');
    expect(failureReasonFor(new Error('No AI response'))).toBe('error');
    expect(failureReasonFor('weird')).toBe('error');
  });
});
