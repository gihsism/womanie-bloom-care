// After "Delete my account" the server has erased her data, but this
// browser still holds local copies the app keeps for speed and offline use
// (date of birth, weight and blood-pressure logs, check-ins, unsent
// changes...). This removes them, so a deleted account leaves nothing
// behind on the device either.
//
// Removed:
// - every localStorage / sessionStorage key that contains her user id
//   (womanie_basic_info_<id>, postpartum:<id>:milestones, ...);
// - the few keys that identify her without the id: the last sign-in email
//   and method, the onboarding answers, and running baby feed / sleep
//   timers (keyed by baby id).
// Other accounts' keys on a shared device and plain device settings (the
// dismissed install banner) are left alone.

const IDENTITY_KEYS = ['womanie_last_email', 'womanie_last_method', 'womanie-onboarding'];
const BABY_TIMER = /^womanie_baby_(feed|sleep)_active_/;

function clearStore(store: Storage | undefined, hasHerId: RegExp): number {
  if (!store) return 0;
  const doomed: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key) continue;
    if (hasHerId.test(key) || IDENTITY_KEYS.includes(key) || BABY_TIMER.test(key)) doomed.push(key);
  }
  for (const key of doomed) store.removeItem(key);
  return doomed.length;
}

/** Removes her local copies; returns how many keys were removed. Never throws. */
export function clearDeviceDataFor(userId: string | null | undefined): number {
  if (!userId) return 0;
  // Her id as a whole segment of the key (keys join parts with _ or :), so
  // id "u1" never matches another account's "u12".
  const escaped = userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasHerId = new RegExp(`(^|[_:])${escaped}($|[_:])`);
  let removed = 0;
  try { removed += clearStore(globalThis.localStorage, hasHerId); } catch { /* storage blocked */ }
  try { removed += clearStore(globalThis.sessionStorage, hasHerId); } catch { /* storage blocked */ }
  return removed;
}
