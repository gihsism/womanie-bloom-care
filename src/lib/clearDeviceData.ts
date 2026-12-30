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
//   timers (keyed by baby id);
// - the saved session (womanie_session_cache: her id, email and name, so
//   the app opens signed in while offline), when it is hers;
// - the chat history older app versions kept on the device
//   (womanie_chat_history, no id in the key), but only when no other account
//   has used this browser and hers is old enough to have written them
//   (LEGACY_CHAT_ENDED; an unknown date keeps them): they could be that person's only copy, and
//   nobody loses history through someone else's deletion.
// Other accounts' keys on a shared device and plain device settings (the
// dismissed install banner) are left alone.

const IDENTITY_KEYS = ['womanie_last_email', 'womanie_last_method', 'womanie-onboarding'];
const LEGACY_CHAT_KEY = 'womanie_chat_history';
/** The last day the app wrote that key (2026-04-21) is over: a later account cannot own what is in it. */
const LEGACY_CHAT_ENDED = Date.parse('2026-04-22T00:00:00Z');
const ACCOUNT_ID = /(?:^|[_:])(user_[A-Za-z0-9]+)(?=$|[_:])/;
// src/lib/sessionCache.ts SESSION_CACHE_KEY (not imported: this file stays dependency-free).
const SESSION_CACHE_KEY = 'womanie_session_cache';

function sessionIsHers(raw: string | null, userId: string): boolean {
  if (!raw) return false;
  try {
    return (JSON.parse(raw) as { id?: unknown })?.id === userId;
  } catch {
    return false;
  }
}
const BABY_TIMER = /^womanie_baby_(feed|sleep)_active_/;

/** Whether another account left anything in this store (its id in a key, or the saved session). */
function hasOtherAccount(store: Storage, userId: string): boolean {
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i) ?? '';
    const id = ACCOUNT_ID.exec(key)?.[1];
    if (id && id !== userId) return true;
    if (key === SESSION_CACHE_KEY && !sessionIsHers(store.getItem(key), userId)) return true;
  }
  return false;
}

function clearStore(store: Storage | undefined, hasHerId: RegExp, userId: string, couldOwnLegacyChat: boolean): number {
  if (!store) return 0;
  const doomed: string[] = [];
  const keepLegacyChat = !couldOwnLegacyChat || hasOtherAccount(store, userId);
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key) continue;
    if (hasHerId.test(key) || IDENTITY_KEYS.includes(key) || BABY_TIMER.test(key)) doomed.push(key);
    else if (key === LEGACY_CHAT_KEY && !keepLegacyChat) doomed.push(key);
    else if (key === SESSION_CACHE_KEY && sessionIsHers(store.getItem(key), userId)) doomed.push(key);
  }
  for (const key of doomed) store.removeItem(key);
  return doomed.length;
}

/** Removes her local copies; returns how many keys were removed. Never throws. */
export function clearDeviceDataFor(userId: string | null | undefined, accountCreatedAt?: string | null): number {
  if (!userId) return 0;
  // Her id as a whole segment of the key (keys join parts with _ or :), so
  // id "u1" never matches another account's "u12".
  const escaped = userId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasHerId = new RegExp(`(^|[_:])${escaped}($|[_:])`);
  const created = Date.parse(accountCreatedAt ?? '');
  const couldOwnLegacyChat = created < LEGACY_CHAT_ENDED; // false for an unknown date (NaN)
  let removed = 0;
  try { removed += clearStore(globalThis.localStorage, hasHerId, userId, couldOwnLegacyChat); } catch { /* storage blocked */ }
  try { removed += clearStore(globalThis.sessionStorage, hasHerId, userId, couldOwnLegacyChat); } catch { /* storage blocked */ }
  return removed;
}
