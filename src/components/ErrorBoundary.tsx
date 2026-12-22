import { Component, type ReactNode } from 'react';
import { captureException } from '@/lib/monitoring';
import { Button } from '@/components/ui/button';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { hardReload, isStaleChunkError, reloadOnceForStaleChunk } from '@/lib/staleChunk';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Code from the previous deploy is gone: reload once instead of showing the error.
    if (isStaleChunkError(error) && reloadOnceForStaleChunk()) return;
    console.error('ErrorBoundary caught:', error, info.componentStack);
    // Forward to Sentry so renders that crash the tree show up in the
    // dashboard alongside the API errors. componentStack lands on the
    // event as the React component stack context.
    captureException(error, {
      contexts: { react: { componentStack: info.componentStack } },
    });
  }

  render() {
    if (this.state.hasError) {
      // `fallback={null}` means "render nothing" (e.g. the toaster), not "use the default card".
      if (this.props.fallback !== undefined) return this.props.fallback;
      const stale = isStaleChunkError(this.state.error);
      // Offline + missing chunk = a screen not saved on the phone yet (e.g.
      // before the offline copy finished downloading), not a new version.
      const offline = stale && typeof navigator !== 'undefined' && navigator.onLine === false;

      return (
        <div className="min-h-[50vh] flex items-center justify-center px-4">
          <div className="max-w-sm text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto">
              <AlertTriangle className="h-7 w-7 text-destructive" />
            </div>
            <h2 className="text-lg font-bold">{offline ? "You're offline" : stale ? 'Womanie was just updated' : 'Something went wrong'}</h2>
            <p className="text-sm text-muted-foreground">
              {offline
                ? 'This screen is not saved on your phone yet. It opens once you are back online.'
                : stale
                ? 'Loading the new version. If this screen stays, tap Refresh.'
                : 'An unexpected error occurred. Try refreshing the page.'}
            </p>
            <div className="flex gap-2 justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.location.assign('/')}
              >
                <Home className="h-4 w-4 mr-1.5" />
                Home
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  // Drop the offline cache too: a plain reload can bring back
                  // the same stale page from the service worker. Not offline:
                  // that would leave no app at all until she is back online.
                  if (offline) window.location.reload();
                  else void hardReload();
                }}
              >
                <RefreshCw className="h-4 w-4 mr-1.5" />
                Refresh
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
