// Build-time entry (never shipped to the browser): renders one public route
// of the real app to HTML. Used by scripts/vite-plugin-prerender.ts and the
// prerender tests.
import { Writable } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import type { ReactNode } from 'react';
import App from './App';

export { PRERENDER_ROUTES, APP_SHELL_FILE, htmlFileFor, buildPrerenderedPage } from './lib/prerender';

// The pages are rendered as a first-time visitor sees them: empty browser
// storage. (Node has no localStorage, or since v25 a half-working one.)
function emptyStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: (k: string) => items.get(k) ?? null,
    key: (i: number) => [...items.keys()][i] ?? null,
    removeItem: (k: string) => { items.delete(k); },
    setItem: (k: string, v: string) => { items.set(k, String(v)); },
  };
}

function provideEmptyStorage() {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    let works = false;
    try { works = typeof globalThis[name]?.getItem === 'function'; } catch { /* throws when unset */ }
    if (!works) Object.defineProperty(globalThis, name, { value: emptyStorage(), configurable: true, writable: true });
  }
}

/** The route's markup, with every lazy page loaded (waits for all Suspense). */
export function render(url: string): Promise<string> {
  provideEmptyStorage();
  const Router = ({ children }: { children?: ReactNode }) => <StaticRouter location={url}>{children}</StaticRouter>;
  return new Promise((resolve, reject) => {
    let html = '';
    let failed: unknown = null;
    const sink = new Writable({
      write(chunk, _enc, done) {
        html += chunk.toString();
        done();
      },
      final(done) {
        if (failed) reject(failed);
        else resolve(html);
        done();
      },
    });
    const stream = renderToPipeableStream(<App Router={Router} />, {
      onAllReady() {
        stream.pipe(sink);
      },
      onShellError: reject,
      onError(error) {
        // A page that throws while rendering must fail the build, not ship
        // an error screen as the static page.
        failed = error;
      },
    });
  });
}
