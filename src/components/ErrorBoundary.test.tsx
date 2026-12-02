import { lazy, Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

vi.mock('@/lib/monitoring', () => ({ captureException: vi.fn() }));

function Boom(): JSX.Element {
  throw new Error('kaboom');
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // The stale-chunk recovery reloads at most once a minute: pretend it already did,
    // so the test never triggers a real reload.
    sessionStorage.setItem('womanie_stale_chunk_reload', String(Date.now()));
  });

  it('shows the default error card when no fallback is given', () => {
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('fallback={null} renders nothing instead of the default card', () => {
    const { container } = render(<ErrorBoundary fallback={null}><Boom /></ErrorBoundary>);
    expect(container).toBeEmptyDOMElement();
  });

  // The 2026-12-02 blank screen: the lazily loaded toaster sits outside the
  // page boundary; when its file was missing right after a deploy, the error
  // unmounted the whole app. Its own boundary keeps the rest of the page.
  it('a lazy side component whose file failed to load does not take down its siblings', async () => {
    const Missing = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/toaster-x.js')));
    render(
      <div>
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}><Missing /></Suspense>
        </ErrorBoundary>
        <p>the app</p>
      </div>,
    );
    expect(await screen.findByText('the app')).toBeInTheDocument();
    expect(screen.queryByText('Womanie was just updated')).not.toBeInTheDocument();
  });
});
