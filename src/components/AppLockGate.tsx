import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import {
  MAX_TRIES, PAUSE_MS, PIN_MAX, checkPin, local, markHidden, markUnlocked, markVisible, pathLocks,
  readLock, removeLock, sessionStore, shouldLock,
} from '@/lib/appLock';
import { APP_LOCK_EVENT } from '@/lib/appLockEvents';

// Shows the PIN screen instead of the page while the app is locked (see
// lib/appLock.ts). The page underneath is not rendered at all, so nothing
// of her data is on screen or in the page while it is locked.

export default function AppLockGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const userId = user?.id ?? null;
  const [locked, setLocked] = useState(() => (userId ? shouldLock(local(), sessionStore(), userId) : false));

  // Re-evaluate when the account changes or the PIN is set / removed in Me.
  useEffect(() => {
    if (!userId) { setLocked(false); return; }
    setLocked(shouldLock(local(), sessionStore(), userId));
    const onChange = () => setLocked(shouldLock(local(), sessionStore(), userId));
    window.addEventListener(APP_LOCK_EVENT, onChange);
    return () => window.removeEventListener(APP_LOCK_EVENT, onChange);
  }, [userId]);

  // In the background for a minute or more: lock again on return.
  useEffect(() => {
    if (!userId) return;
    const onVis = () => {
      if (!readLock(local(), userId)) return;
      if (document.visibilityState === 'hidden') markHidden(sessionStore(), userId);
      else if (markVisible(local(), sessionStore(), userId)) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [userId]);

  if (!userId || !locked || !pathLocks(pathname)) return <>{children}</>;
  return <LockScreen userId={userId} onUnlock={() => { markUnlocked(sessionStore(), userId); setLocked(false); }} />;
}

function LockScreen({ userId, onUnlock }: { userId: string; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tries = useRef(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [, tick] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  // Count the pause down once a second.
  useEffect(() => {
    if (pausedUntil <= Date.now()) return;
    const t = window.setInterval(() => {
      tick(n => n + 1);
      if (Date.now() >= pausedUntil) { window.clearInterval(t); inputRef.current?.focus(); }
    }, 1000);
    return () => window.clearInterval(t);
  }, [pausedUntil]);

  const waitSeconds = Math.max(0, Math.ceil((pausedUntil - Date.now()) / 1000));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || waitSeconds > 0) return;
    const lock = readLock(local(), userId);
    if (!lock) { onUnlock(); return; }
    setBusy(true);
    const ok = await checkPin(lock, pin);
    setBusy(false);
    if (ok) { onUnlock(); return; }
    tries.current += 1;
    setPin('');
    if (tries.current >= MAX_TRIES) {
      tries.current = 0;
      setPausedUntil(Date.now() + PAUSE_MS);
      setError(`That PIN was not right ${MAX_TRIES} times. Try again in ${PAUSE_MS / 1000} seconds.`);
    } else {
      setError('That PIN was not right. Try again.');
      inputRef.current?.focus();
    }
  };

  const forgot = () => {
    // Signing in again with her password proves it is her; the lock goes
    // with the sign-out so she is not locked out of her own account.
    removeLock(local(), sessionStore(), userId);
    window.location.href = '/api/auth/logout';
  };

  return (
    <main className="fixed inset-0 z-[60] overflow-y-auto bg-background flex items-center justify-center px-4" data-testid="app-lock">
      {/* Over the tab bar (z-40) and install banner (z-50): nothing else is reachable while locked. */}
      <form onSubmit={submit} className="w-full max-w-xs text-center space-y-5">
        <div className="mx-auto h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
          <Lock className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h1 className="font-display text-[24px] font-normal leading-tight">Womanie is locked</h1>
          <p className="text-sm text-muted-foreground mt-1">Enter your PIN to open it.</p>
        </div>
        <Input
          ref={inputRef}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]*"
          maxLength={PIN_MAX}
          aria-label="PIN"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'app-lock-error' : undefined}
          className="text-center text-2xl tracking-[0.5em] h-12"
          value={pin}
          disabled={waitSeconds > 0}
          onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX)); setError(null); }}
        />
        <div aria-live="polite" id="app-lock-error" className="min-h-[1.25rem] text-sm text-destructive">
          {waitSeconds > 0 ? `Try again in ${waitSeconds} seconds.` : error}
        </div>
        <Button type="submit" className="w-full" disabled={busy || pin.length < 4 || waitSeconds > 0}>
          {busy ? 'Checking…' : 'Unlock'}
        </Button>
        <p className="text-xs text-muted-foreground">
          Forgot your PIN?{' '}
          <button type="button" className="underline underline-offset-2" onClick={forgot}>
            Sign out
          </button>{' '}
          and sign in again with your password. That removes the PIN on this device.
        </p>
      </form>
    </main>
  );
}
