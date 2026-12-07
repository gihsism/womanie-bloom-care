// Fired on window when the PIN is set or removed in Me, so AppLockGate
// re-reads it without a reload. Separate file: Settings imports only this,
// not the gate.
export const APP_LOCK_EVENT = 'womanie:app-lock-changed';

export function emitAppLockChange(): void {
  try { window.dispatchEvent(new Event(APP_LOCK_EVENT)); } catch { /* not in a browser */ }
}
