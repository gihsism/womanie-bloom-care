// After a deploy, a page that was already open (or an old copy of the page
// kept by the offline cache / service worker) can ask for a code chunk from
// the previous version that no longer exists. The import fails and the error
// screen shows. The fix is to reload so the page picks up the new version.
// A plain reload is not enough when the service worker keeps serving the old
// page, so the recovery also drops the offline cache first. The guard stops
// a reload loop if the chunk is genuinely unreachable (offline, outage).

const KEY = 'womanie_stale_chunk_reload';
const WINDOW_MS = 60_000;

export function isStaleChunkError(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed|'[\w$]+\._result\.default'|reading 'default'\)/i.test(msg);
}

/** Screens opened before (runtime cache in vite.config.ts): kept, so they still open offline after a recovery. */
export const KEPT_CACHES = ['womanie-chunks'];
const PROBE_TIMEOUT_MS = 4000;

/**
 * Can the server hand us a fresh app right now? navigator.onLine is true on
 * a weak signal where nothing loads; wiping the offline copy then leaves no
 * app at all. Checked with the app shell, bypassing every cache.
 */
export async function serverReachable(timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), timeoutMs);
  try {
    const res = await Promise.race([
      fetch('/app.html', { cache: 'no-store', signal: ctrl?.signal }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Drop the service worker and its caches (except KEPT_CACHES), then reload
 * from the network. Only when the server answers: otherwise a plain reload,
 * which keeps the offline copy.
 */
export async function hardReload(): Promise<void> {
  if (!(await serverReachable())) {
    window.location.reload();
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => !KEPT_CACHES.includes(k)).map(k => caches.delete(k).catch(() => false)));
    }
  } catch {
    // best effort: reload anyway
  }
  window.location.reload();
}

/** Recover once; returns false (and does nothing) if we already tried within the last minute. */
export function reloadOnceForStaleChunk(now = Date.now(), reload: () => void = () => { void hardReload(); }): boolean {
  // Offline, a missing chunk is a screen not cached yet (only the first
  // screens are precached), not a stale deploy: dropping the offline cache
  // and reloading would leave her with no app at all until she is back online.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (last && now - last < WINDOW_MS) return false;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    return false; // no storage: don't risk a loop
  }
  reload();
  return true;
}
