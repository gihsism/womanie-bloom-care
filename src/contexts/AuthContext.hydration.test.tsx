import { describe, it, expect, vi, afterEach } from 'vitest';
import { lazy, Suspense, type ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act } from '@testing-library/react';

vi.mock('@/lib/account-data', () => ({ syncAccountData: vi.fn().mockResolvedValue({ ok: true }) }));

import { AuthProvider, useAuth } from './AuthContext';

// A pre-rendered public page is a lazily loaded route. Live, the session
// check often answers before the page's code has arrived; that answer must
// not make React discard the ready-made page and draw it again (React
// error #421 on womanie.info, 2026-12-02, fixed by applying it as a
// transition).

function Page() {
  const { user } = useAuth(); // consumes the context, like Navigation does
  return <h1 data-signed-in={user ? 'yes' : 'no'}>Built by women who needed it</h1>;
}

describe('AuthProvider and pre-rendered pages', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; document.body.innerHTML = ''; });

  it('the session answer arriving before the page code does not redraw the page', async () => {
    const Tree = ({ LazyPage }: { LazyPage: ComponentType }) => (
      <AuthProvider>
        <Suspense fallback={<p>Loading...</p>}>
          <LazyPage />
        </Suspense>
      </AuthProvider>
    );

    // Server markup (the page already resolved, as the build waits for it).
    globalThis.fetch = vi.fn() as unknown as typeof fetch;
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Tree LazyPage={Page} />);
    document.body.appendChild(container);
    const serverH1 = container.querySelector('h1');
    expect(serverH1).not.toBeNull();

    // Browser: the session check answers at once, the page code 100 ms later.
    globalThis.fetch = vi.fn().mockResolvedValue({ status: 200, ok: true, json: async () => ({ user: null }) }) as unknown as typeof fetch;
    let release!: () => void;
    const SlowPage = lazy(() => new Promise<{ default: typeof Page }>((resolve) => { release = () => resolve({ default: Page }); }));
    const recoverable: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <Tree LazyPage={SlowPage} />, { onRecoverableError: (e) => recoverable.push(e) });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); // session answer lands first
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 30)); });

    expect(recoverable).toEqual([]);
    expect(container.querySelector('h1')).toBe(serverH1); // same node: taken over, not redrawn
  });
});
