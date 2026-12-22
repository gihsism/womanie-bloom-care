// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { db } from './client';
import { onClientOutdated, resetClientOutdated, saveErrorMessage } from '@/lib/clientOutdated';

describe('db client: the current-version marker and an outdated reply', () => {
  const update = vi.fn().mockResolvedValue(undefined);
  const getRegistration = vi.fn();

  beforeEach(() => {
    resetClientOutdated();
    update.mockClear();
    getRegistration.mockReset().mockResolvedValue({ update });
    Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration }, configurable: true });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    // @ts-expect-error test cleanup
    delete navigator.serviceWorker;
  });

  it('marks every /api/db call, reads and writes alike', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ rows: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await db.from('birth_plans').select('plan');
    await db.from('medications').update({ dose: '2' }).eq('id', 'm1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls) {
      expect((call[1] as RequestInit).headers).toMatchObject({ 'X-Womanie-Client': 'merge-1' });
    }
  });

  it('a 426 reply returns the error and asks the service worker for the new version (once)', async () => {
    const body = { error: 'out of date', code: 'client_outdated', reload: true };
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status: 426 })));
    const r1 = await db.from('medications').update({ dose: '2' }).eq('id', 'm1');
    const r2 = await db.from('medications').update({ dose: '3' }).eq('id', 'm1');
    expect(r1.error).toMatchObject({ code: 'client_outdated' });
    expect(r2.data).toBeNull();
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(getRegistration).toHaveBeenCalledTimes(1);
  });

  it('other errors do not trigger an update check', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
    await db.from('medications').select('*');
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it('without a service worker (iOS web view), reloads on the next hide, not while visible', () => {
    // @ts-expect-error test: no service worker
    delete navigator.serviceWorker;
    const reload = vi.fn();
    resetClientOutdated(reload);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    expect(onClientOutdated()).toBe(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).toHaveBeenCalledTimes(1);
    hidden.mockRestore();
    resetClientOutdated();
  });

  it('the save message names the reload only for the 426 reply', () => {
    expect(saveErrorMessage({ code: 'client_outdated' }, 'Could not save.')).toBe('A newer version is ready — please reload');
    expect(saveErrorMessage({ error: 'Database error' }, 'Could not save.')).toBe('Could not save.');
    expect(saveErrorMessage(null, 'Could not save.')).toBe('Could not save.');
  });
});
