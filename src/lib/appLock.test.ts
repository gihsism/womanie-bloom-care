import { describe, expect, it } from 'vitest';
import {
  LOCK_AFTER_MS, checkPin, lockKey, markHidden, markUnlocked, markVisible, pathLocks, readLock, removeLock,
  setPin, shouldLock, validPin,
} from './appLock';

function mem() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

describe('appLock', () => {
  it('accepts 4 to 6 digits only', () => {
    expect(validPin('1234')).toBe(true);
    expect(validPin('123456')).toBe(true);
    expect(validPin('123')).toBe(false);
    expect(validPin('1234567')).toBe(false);
    expect(validPin('12a4')).toBe(false);
  });

  it('stores a salted hash, never the PIN, and checks it', async () => {
    const store = mem();
    await setPin(store, 'u1', '2468');
    const raw = store.getItem(lockKey('u1'))!;
    expect(raw).not.toContain('2468');
    const lock = readLock(store, 'u1')!;
    expect(lock.hash).toHaveLength(64);
    expect(await checkPin(lock, '2468')).toBe(true);
    expect(await checkPin(lock, '2469')).toBe(false);
    expect(await checkPin(lock, '')).toBe(false);
  });

  it('two accounts on one device have separate PINs', async () => {
    const store = mem();
    await setPin(store, 'u1', '1111');
    expect(readLock(store, 'u2')).toBeNull();
  });

  it('locks a new tab, stays open once unlocked, and locks again after a minute away', async () => {
    const store = mem();
    const session = mem();
    expect(shouldLock(store, session, 'u1')).toBe(false); // no PIN, no lock
    await setPin(store, 'u1', '1234');
    expect(shouldLock(store, session, 'u1')).toBe(true);
    markUnlocked(session, 'u1');
    expect(shouldLock(store, session, 'u1')).toBe(false);

    markHidden(session, 'u1', 1_000);
    expect(markVisible(store, session, 'u1', 1_000 + LOCK_AFTER_MS - 1)).toBe(false);
    expect(shouldLock(store, session, 'u1')).toBe(false);

    markHidden(session, 'u1', 5_000);
    expect(markVisible(store, session, 'u1', 5_000 + LOCK_AFTER_MS)).toBe(true);
    expect(shouldLock(store, session, 'u1')).toBe(true);
  });

  it('removing the lock opens the app', async () => {
    const store = mem();
    const session = mem();
    await setPin(store, 'u1', '1234');
    removeLock(store, session, 'u1');
    expect(shouldLock(store, session, 'u1')).toBe(false);
  });

  it('broken or blocked storage means no lock, never a crash', () => {
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(readLock(throwing, 'u1')).toBeNull();
    expect(shouldLock(throwing, throwing, 'u1')).toBe(false);
    expect(shouldLock(null, null, 'u1')).toBe(false);
    const junk = mem();
    junk.setItem(lockKey('u1'), '{not json');
    expect(readLock(junk, 'u1')).toBeNull();
  });

  it('locks the signed-in pages, not the public site or sign-in', () => {
    expect(pathLocks('/dashboard')).toBe(true);
    expect(pathLocks('/dashboard/stage')).toBe(true);
    expect(pathLocks('/doctor/dashboard')).toBe(true);
    expect(pathLocks('/onboarding/basic-info')).toBe(true);
    expect(pathLocks('/')).toBe(false);
    expect(pathLocks('/auth/login')).toBe(false);
    expect(pathLocks('/privacy')).toBe(false);
    expect(pathLocks('/doctors/abc')).toBe(false);
  });
});
