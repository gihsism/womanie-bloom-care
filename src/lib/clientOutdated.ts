// The server answered 426 (api/_lib/whole-row-retire.ts): this copy of the
// app is older than the server expects. Ask the service worker to fetch the
// new version. registerType is autoUpdate, so the new worker takes over and
// main.tsx's controllerchange handler reloads at a safe moment (right after
// opening, or once the app is in the background), never under her typing.
// At most once a minute, so a run of refused saves checks once.

const WINDOW_MS = 60_000;
let lastCheck = 0;

export function onClientOutdated(now = Date.now()): boolean {
  if (lastCheck && now - lastCheck < WINDOW_MS) return false;
  lastCheck = now;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistration()
        .then(r => r?.update())
        .catch(() => { /* offline: the next foreground check retries */ });
    }
  } catch {
    // best effort
  }
  return true;
}

/** For tests. */
export function resetClientOutdated(): void {
  lastCheck = 0;
}
