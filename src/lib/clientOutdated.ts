// The server answered 426 (api/_lib/whole-row-retire.ts): this copy of the
// app is older than the server expects. Ask the service worker to fetch the
// new version. registerType is autoUpdate, so the new worker takes over and
// main.tsx's controllerchange handler reloads at a safe moment (right after
// opening, or once the app is in the background), never under her typing.
// At most once a minute, so a run of refused saves checks once.

const WINDOW_MS = 60_000;
let lastCheck = 0;
let reloadScheduled = false;
let reloadPage: () => void = () => window.location.reload();

/** What a save shows when the server says this version is out of date. */
export const OUTDATED_SAVE_MESSAGE = 'A newer version is ready — please reload';

/** The 426 reply's error (code client_outdated), as returned by the db client. */
export function isClientOutdated(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: unknown }).code === 'client_outdated';
}

/** The message for a failed save: the reload hint for a 426, else the fallback. */
export function saveErrorMessage(err: unknown, fallback: string): string {
  return isClientOutdated(err) ? OUTDATED_SAVE_MESSAGE : fallback;
}

export function onClientOutdated(now = Date.now()): boolean {
  if (lastCheck && now - lastCheck < WINDOW_MS) return false;
  lastCheck = now;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
      void navigator.serviceWorker.getRegistration()
        .then(r => r?.update())
        .catch(() => { /* offline: the next foreground check retries */ });
    } else if (typeof document !== 'undefined' && !reloadScheduled) {
      // No service worker (e.g. the iOS app's web view): reload the next
      // time the app goes to the background, as main.tsx does, so nothing
      // she is typing is lost.
      reloadScheduled = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) reloadPage();
      });
    }
  } catch {
    // best effort
  }
  return true;
}

/** For tests. */
export function resetClientOutdated(reload?: () => void): void {
  lastCheck = 0;
  reloadScheduled = false;
  reloadPage = reload ?? (() => window.location.reload());
}
