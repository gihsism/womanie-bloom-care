import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { PIN_MAX, PIN_MIN, local, markUnlocked, readLock, removeLock, sessionStore, setPin, validPin } from '@/lib/appLock';
import { emitAppLockChange } from '@/lib/appLockEvents';

// Me -> Privacy & your data -> "Lock with a PIN" (lib/appLock.ts).

export default function AppLockSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.id ?? '';
  const [enabled, setEnabled] = useState(() => !!(userId && readLock(local(), userId)));
  const [editing, setEditing] = useState(false);
  const [pin, setPinValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const storageBlocked = local() === null;

  if (!userId) return null;

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, PIN_MAX);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!validPin(pin)) { setError(`Use ${PIN_MIN} to ${PIN_MAX} digits.`); return; }
    if (pin !== confirm) { setError('The two PINs are not the same.'); return; }
    const store = local();
    if (!store) { setError('This browser does not allow saving a PIN (private window?).'); return; }
    setBusy(true);
    try {
      await setPin(store, userId, pin);
      // She just typed it: this tab stays open.
      markUnlocked(sessionStore(), userId);
      emitAppLockChange();
      setEnabled(true);
      setEditing(false);
      setPinValue('');
      setConfirm('');
      setError(null);
      toast({ title: enabled ? 'PIN changed' : 'PIN lock on', description: 'Womanie asks for it when you open it on this device.' });
    } catch {
      setError('Could not save the PIN. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const turnOff = () => {
    removeLock(local(), sessionStore(), userId);
    emitAppLockChange();
    setEnabled(false);
    setEditing(false);
    toast({ title: 'PIN lock off', description: 'Womanie opens without a PIN on this device.' });
  };

  return (
    <Card data-testid="app-lock-settings">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="h-5 w-5" aria-hidden="true" />
          Lock with a PIN
        </CardTitle>
        <CardDescription>
          {enabled
            ? 'On for this device. Womanie asks for your PIN when you open it, and again after a minute in the background.'
            : 'For a shared or borrowed phone: Womanie asks for a PIN before it shows anything.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {storageBlocked ? (
          <p className="text-sm text-muted-foreground">This browser does not allow saving a PIN (for example in a private window).</p>
        ) : editing ? (
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="app-lock-pin">{enabled ? 'New PIN' : 'PIN'} ({PIN_MIN} to {PIN_MAX} digits)</Label>
              <Input id="app-lock-pin" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="new-password"
                maxLength={PIN_MAX} value={pin} onChange={e => { setPinValue(digits(e.target.value)); setError(null); }} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="app-lock-confirm">Type it again</Label>
              <Input id="app-lock-confirm" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="new-password"
                maxLength={PIN_MAX} value={confirm} onChange={e => { setConfirm(digits(e.target.value)); setError(null); }} />
            </div>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save PIN'}</Button>
              <Button type="button" variant="ghost" onClick={() => { setEditing(false); setPinValue(''); setConfirm(''); setError(null); }}>Cancel</Button>
            </div>
          </form>
        ) : enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}>Change PIN</Button>
            <Button variant="ghost" onClick={turnOff}>Turn off</Button>
          </div>
        ) : (
          <Button variant="outline" className="w-full" onClick={() => setEditing(true)}>Set a PIN</Button>
        )}
        <p className="text-[11px] text-muted-foreground">
          The PIN is kept only on this device, and only in a scrambled form. Forgot it? Sign out and sign in again
          with your password: that removes the PIN on this device. Your data itself stays protected by your account, as before.
        </p>
      </CardContent>
    </Card>
  );
}
