// App lock: a 4-6 digit PIN that hides Womanie on this device until it
// is typed (Me -> Privacy & your data -> "Lock with a PIN"). For a shared
// or borrowed phone: it stops someone who picks the phone up from reading
// her cycle, pregnancy or results. It is a screen, not encryption: her
// data stays protected by her account on the server, as before.
//
// Per account and per device, in localStorage: a random salt and the
// PBKDF2-SHA-256 hash of the PIN, never the PIN itself. Forgot the PIN?
// Signing out removes the lock for that account on this device; signing
// back in with her password proves it is her.
//
// Every storage access is wrapped: a private window or blocked storage
// simply means no lock, never a broken app.

export const PIN_MIN = 4;
export const PIN_MAX = 6;
/** Locks again when the app was in the background at least this long. */
export const LOCK_AFTER_MS = 60_000;
/** Wrong tries before a pause, and how long the pause is. */
export const MAX_TRIES = 5;
export const PAUSE_MS = 30_000;
const ITERATIONS = 100_000;

export interface StoredLock {
  v: 1;
  salt: string; // hex
  hash: string; // hex
}

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const lockKey = (userId: string) => `womanie_app_lock_${userId}`;
/** Session flag: unlocked in this tab (survives reloads, not a closed tab). */
export const unlockedKey = (userId: string) => `womanie_app_unlocked_${userId}`;
/** When the tab went to the background, for LOCK_AFTER_MS. */
export const hiddenAtKey = (userId: string) => `womanie_app_hidden_at_${userId}`;

export function validPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}

const toHex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(b instanceof Uint8Array ? b : new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => new Uint8Array((h.match(/../g) ?? []).map(x => parseInt(x, 16)));

export async function hashPin(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}

export function readLock(store: KV | null, userId: string): StoredLock | null {
  try {
    const raw = store?.getItem(lockKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<StoredLock>;
    return v && v.v === 1 && typeof v.salt === 'string' && typeof v.hash === 'string' && v.hash.length === 64
      ? (v as StoredLock)
      : null;
  } catch {
    return null;
  }
}

export async function setPin(store: KV, userId: string, pin: string): Promise<void> {
  if (!validPin(pin)) throw new Error('PIN must be 4 to 6 digits');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashPin(pin, salt);
  store.setItem(lockKey(userId), JSON.stringify({ v: 1, salt, hash } satisfies StoredLock));
}

export async function checkPin(lock: StoredLock, pin: string): Promise<boolean> {
  if (!validPin(pin)) return false;
  const h = await hashPin(pin, lock.salt);
  // Constant-time-ish comparison; the hash never leaves the device anyway.
  let diff = h.length ^ lock.hash.length;
  for (let i = 0; i < Math.min(h.length, lock.hash.length); i++) diff |= h.charCodeAt(i) ^ lock.hash.charCodeAt(i);
  return diff === 0;
}

export function removeLock(store: KV | null, session: KV | null, userId: string): void {
  try { store?.removeItem(lockKey(userId)); } catch { /* storage blocked */ }
  try { session?.removeItem(unlockedKey(userId)); session?.removeItem(hiddenAtKey(userId)); } catch { /* storage blocked */ }
}

/**
 * Whether the app should show the lock now: a PIN is set and this tab has
 * not been unlocked, or it was in the background for LOCK_AFTER_MS.
 */
export function shouldLock(store: KV | null, session: KV | null, userId: string, now = Date.now()): boolean {
  if (!readLock(store, userId)) return false;
  try {
    if (session?.getItem(unlockedKey(userId)) !== '1') return true;
    const hiddenAt = Number(session?.getItem(hiddenAtKey(userId)) ?? '');
    return Number.isFinite(hiddenAt) && hiddenAt > 0 && now - hiddenAt >= LOCK_AFTER_MS;
  } catch {
    return true;
  }
}

export function markUnlocked(session: KV | null, userId: string): void {
  try {
    session?.setItem(unlockedKey(userId), '1');
    session?.removeItem(hiddenAtKey(userId));
  } catch { /* storage blocked: she types the PIN again next time */ }
}

export function markHidden(session: KV | null, userId: string, now = Date.now()): void {
  try { session?.setItem(hiddenAtKey(userId), String(now)); } catch { /* storage blocked */ }
}

/** Back from the background: locks the tab if it was away LOCK_AFTER_MS or more. Returns whether it locked. */
export function markVisible(store: KV | null, session: KV | null, userId: string, now = Date.now()): boolean {
  const lock = shouldLock(store, session, userId, now);
  try {
    if (lock) session?.removeItem(unlockedKey(userId));
    session?.removeItem(hiddenAtKey(userId));
  } catch { /* storage blocked */ }
  return lock;
}

/** Safe accessors: null when the browser blocks storage. */
export function local(): KV | null {
  try { return window.localStorage; } catch { return null; }
}
export function sessionStore(): KV | null {
  try { return window.sessionStorage; } catch { return null; }
}

/** Pages that never lock: the public site, sign-in / sign-up and the doctor directory. Everything else shows her data. */
const OPEN_PREFIXES = ['/auth/', '/privacy', '/about', '/product', '/for-patients', '/for-doctors', '/pricing', '/blog', '/community', '/library', '/find-doctor', '/doctors/', '/welcome', '/install'];
export function pathLocks(pathname: string): boolean {
  if (pathname === '/' || pathname === '') return false;
  return !OPEN_PREFIXES.some(p => pathname === p.replace(/\/$/, '') || pathname.startsWith(p));
}
