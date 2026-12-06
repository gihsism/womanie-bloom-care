import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const isMaintenanceOnFn = vi.fn();
const maintenanceMessageFn = vi.fn();

vi.mock('../_lib/maintenance.js', () => ({
  isMaintenanceOn: () => isMaintenanceOnFn(),
  maintenanceMessage: () => maintenanceMessageFn(),
  blockIfMaintenance: vi.fn().mockReturnValue(false),
}));

import handler from './maintenance';
import { ROUTES } from '../router';

function mockRes() {
  let status = 200;
  const r: { _status: number; _body: unknown; _headers: Record<string, string> } & Partial<VercelResponse> = {
    _status: 200, _body: null, _headers: {},
    end: vi.fn() as VercelResponse['end'],
  };
  r.setHeader = (name: string, value: string) => { r._headers[name as string] = value; return r as unknown as VercelResponse; };
  r.status = (code: number) => { status = code; r._status = code; return r as unknown as VercelResponse; };
  r.json = (data: unknown) => { r._body = data; r._status = status; return r as unknown as VercelResponse; };
  return r as typeof r & VercelResponse;
}

function req(method = 'GET'): VercelRequest {
  return { method, headers: {}, query: {}, body: {} } as unknown as VercelRequest;
}

describe('maintenance handler', () => {
  beforeEach(() => {
    isMaintenanceOnFn.mockReset().mockReturnValue(false);
    maintenanceMessageFn.mockReset().mockReturnValue('Womanie is under maintenance.');
  });

  it('is registered in ROUTES — dispatched through the router, not a standalone function', () => {
    expect(ROUTES['maintenance']).toBeDefined();
  });

  it('OPTIONS returns 200 without calling isMaintenanceOn (CORS preflight)', () => {
    const res = mockRes();
    handler(req('OPTIONS'), res);
    expect(res._status).toBe(200);
    expect(isMaintenanceOnFn).not.toHaveBeenCalled();
  });

  it('POST returns 405 without calling isMaintenanceOn', () => {
    const res = mockRes();
    handler(req('POST'), res);
    expect(res._status).toBe(405);
    expect(isMaintenanceOnFn).not.toHaveBeenCalled();
  });

  it('PUT returns 405 without calling isMaintenanceOn', () => {
    const res = mockRes();
    handler(req('PUT'), res);
    expect(res._status).toBe(405);
    expect(isMaintenanceOnFn).not.toHaveBeenCalled();
  });

  it('DELETE returns 405 without calling isMaintenanceOn', () => {
    const res = mockRes();
    handler(req('DELETE'), res);
    expect(res._status).toBe(405);
    expect(isMaintenanceOnFn).not.toHaveBeenCalled();
  });

  it('GET sets Cache-Control: no-store so the banner stays fresh and is never served from cache', () => {
    const res = mockRes();
    handler(req('GET'), res);
    expect(res._headers['Cache-Control']).toBe('no-store');
  });

  it('GET returns maintenance:false and message:null when maintenance is off', () => {
    isMaintenanceOnFn.mockReturnValue(false);
    const res = mockRes();
    handler(req('GET'), res);
    expect(res._status).toBe(200);
    const body = res._body as { maintenance: boolean; message: string | null };
    expect(body.maintenance).toBe(false);
    // message must be explicitly null (not undefined) so it serialises in JSON
    expect(body.message).toBeNull();
  });

  it('GET returns maintenance:true and a non-null message when maintenance is on', () => {
    isMaintenanceOnFn.mockReturnValue(true);
    maintenanceMessageFn.mockReturnValue('Moving to a new home.');
    const res = mockRes();
    handler(req('GET'), res);
    expect(res._status).toBe(200);
    const body = res._body as { maintenance: boolean; message: string | null };
    expect(body.maintenance).toBe(true);
    expect(typeof body.message).toBe('string');
    expect(body.message).toBe('Moving to a new home.');
  });
});
