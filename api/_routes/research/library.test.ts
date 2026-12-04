import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const getLibraryFn = vi.fn();
const browseItemsFn = vi.fn();
const normalizeLifeStageFn = vi.fn();
const evidenceNotesFn = vi.fn();
const browseItemsHybridFn = vi.fn();

vi.mock('../../_lib/sentry.js', () => ({ withSentry: (h: unknown) => h }));
vi.mock('../../_lib/research/library.js', () => ({
  getLibrary: () => getLibraryFn(),
  browseItems: (...a: unknown[]) => browseItemsFn(...a),
  normalizeLifeStage: (...a: unknown[]) => normalizeLifeStageFn(...a),
  RESEARCH_DISCLAIMER: 'Test disclaimer',
}));
vi.mock('../../_lib/research/evidence-notes.js', () => ({
  evidenceNotes: (...a: unknown[]) => evidenceNotesFn(...a),
}));
vi.mock('../../_lib/research/hybrid.js', () => ({
  browseItemsHybrid: (...a: unknown[]) => browseItemsHybridFn(...a),
}));

import handler from './library';
import { ROUTES } from '../../router';

function mockRes() {
  let status = 200;
  const r: { _status: number; _body: unknown } & Partial<VercelResponse> = {
    _status: 200, _body: null,
    setHeader: vi.fn() as VercelResponse['setHeader'],
    end: vi.fn() as VercelResponse['end'],
  };
  r.status = (code: number) => { status = code; r._status = code; return r as unknown as VercelResponse; };
  r.json = (data: unknown) => { r._body = data; r._status = status; return r as unknown as VercelResponse; };
  return r as typeof r & VercelResponse;
}

const STUB_LIBRARY = {
  version: 'test-2026-12',
  generatedAt: '2026-12-01',
  source: 'test',
  disclaimer: 'test-disclaimer',
  items: [{ id: 'item1', topics: ['iron-deficiency', 'pregnancy-nutrition'] }],
  topics: [
    { id: 'iron-deficiency', label: 'Iron deficiency', stages: ['general'] },
    { id: 'caffeine-pregnancy', label: 'Caffeine in pregnancy', stages: ['pregnancy'] },
  ],
};

function req(method = 'GET', query: Record<string, string> = {}): VercelRequest {
  return { method, headers: {}, query, body: {} } as unknown as VercelRequest;
}

describe('research/library handler', () => {
  beforeEach(() => {
    getLibraryFn.mockReset().mockReturnValue(STUB_LIBRARY);
    browseItemsFn.mockReset().mockReturnValue([]);
    normalizeLifeStageFn.mockReset().mockReturnValue(null);
    evidenceNotesFn.mockReset().mockReturnValue({});
    browseItemsHybridFn.mockReset().mockResolvedValue([]);
  });

  // ROUTES registration guard: handler must be dispatched through api/router.
  // A stray top-level api/ file would consume a Hobby-plan function slot.
  it('is registered in ROUTES under research/library', () => {
    expect(ROUTES['research/library']).toBeDefined();
  });

  it('OPTIONS returns 200 without loading library data', async () => {
    const res = mockRes();
    await handler(req('OPTIONS'), res);
    expect(res._status).toBe(200);
    expect(getLibraryFn).not.toHaveBeenCalled();
  });

  it('405 for write methods without loading library data', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      getLibraryFn.mockClear();
      const res = mockRes();
      await handler(req(method), res);
      expect(res._status).toBe(405);
      expect(getLibraryFn).not.toHaveBeenCalled();
    }
  });

  describe('notes mode (GET ?notes=...)', () => {
    it('200 with version, disclaimer, notes — browse fields absent', async () => {
      evidenceNotesFn.mockReturnValue({ 'iron-pregnancy': { items: [] } });
      const res = mockRes();
      await handler(req('GET', { notes: 'iron-pregnancy' }), res);
      expect(res._status).toBe(200);
      const body = res._body as Record<string, unknown>;
      expect(body.version).toBe('test-2026-12');
      expect(body.disclaimer).toBeTruthy();
      expect(body.notes).toBeDefined();
      // browse-only fields must not appear in notes mode
      expect(body.items).toBeUndefined();
      expect(body.total).toBeUndefined();
    });

    it('sets long-lived Cache-Control header', async () => {
      const res = mockRes();
      await handler(req('GET', { notes: 'iron-pregnancy' }), res);
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    });

    it('notes param is truncated to 400 chars before splitting', async () => {
      // Input longer than 400 chars; the handler slices before splitting,
      // so evidenceNotes receives ids whose joined length is at most 400.
      const longInput = 'x'.repeat(405);
      const res = mockRes();
      await handler(req('GET', { notes: longInput }), res);
      const ids = evidenceNotesFn.mock.calls[0][0] as string[];
      expect(ids.join(',').length).toBeLessThanOrEqual(400);
    });
  });

  describe('browse mode (GET without ?notes)', () => {
    it('200 with version, disclaimer, topics, items and total', async () => {
      browseItemsFn.mockReturnValue([{ id: 'item1', topics: ['iron-deficiency'] }]);
      browseItemsHybridFn.mockResolvedValue([]);
      const res = mockRes();
      await handler(req('GET'), res);
      expect(res._status).toBe(200);
      const body = res._body as Record<string, unknown>;
      expect(body.version).toBe('test-2026-12');
      expect(body.disclaimer).toBeTruthy();
      expect(Array.isArray(body.items)).toBe(true);
      expect(Array.isArray(body.topics)).toBe(true);
      expect(typeof body.total).toBe('number');
    });

    it('sets short Cache-Control header', async () => {
      const res = mockRes();
      await handler(req('GET'), res);
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=300, s-maxage=3600');
    });

    // The handler short-circuits stageParam==='all' → stage=null without calling normalizeLifeStage,
    // then coalesces null to 'all' in the response payload.
    it('stage=all → response stage is "all" and normalizeLifeStage is not called with "all"', async () => {
      const res = mockRes();
      await handler(req('GET', { stage: 'all' }), res);
      const body = res._body as Record<string, unknown>;
      expect(body.stage).toBe('all');
      expect(normalizeLifeStageFn).not.toHaveBeenCalledWith('all');
    });

    it('unknown topic → topic null in response', async () => {
      const res = mockRes();
      await handler(req('GET', { topic: 'nonexistent-topic-xyz' }), res);
      const body = res._body as Record<string, unknown>;
      expect(body.topic).toBeNull();
    });

    it('valid topic from library → topic preserved in response', async () => {
      const res = mockRes();
      await handler(req('GET', { topic: 'iron-deficiency' }), res);
      const body = res._body as Record<string, unknown>;
      expect(body.topic).toBe('iron-deficiency');
    });

    it('q is truncated to 200 chars before passing to browseItemsHybrid', async () => {
      const longQ = 'q'.repeat(205);
      const res = mockRes();
      await handler(req('GET', { q: longQ }), res);
      const callArgs = browseItemsHybridFn.mock.calls[0][0] as { q: string };
      expect(callArgs.q.length).toBeLessThanOrEqual(200);
    });
  });
});
