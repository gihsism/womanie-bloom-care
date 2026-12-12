import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { scorePassword } from '@/lib/password-strength';
import { usePageTitle } from '@/hooks/usePageTitle';

// The page the reset email links to: /auth/reset-password?token=...
// (&doctor=1 from the doctor login). Sets the new password through
// api/_routes/auth/reset-password.ts, which also signs out every device.

type State =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'done' }
  | { kind: 'expired'; message: string }
  | { kind: 'error'; message: string };

const ResetPassword = () => {
  usePageTitle('Set a new password');
  const [params] = useSearchParams();
  const doctor = params.get('doctor') === '1';
  // Read once, then dropped from the address bar so the secret does not
  // linger in the history or a screenshot.
  const [token] = useState(() => params.get('token') ?? '');
  const loginPath = doctor ? '/auth/doctor-login' : '/auth/login';
  const forgotPath = doctor ? '/auth/forgot-password?doctor=1' : '/auth/forgot-password';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [state, setState] = useState<State>(() => (token ? { kind: 'idle' } : { kind: 'expired', message: 'This link is incomplete. Open the link from the email again, or ask for a new one.' }));
  const strength = scorePassword(password);

  useEffect(() => {
    if (token) window.history.replaceState(null, '', doctor ? '/auth/reset-password?doctor=1' : '/auth/reset-password');
  }, [token, doctor]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setProblem('Your new password needs at least 8 characters.');
    if (password !== confirm) return setProblem("The two passwords don't match.");
    setProblem(null);
    setState({ kind: 'saving' });
    try {
      const resp = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) return setState({ kind: 'done' });
      if (data.code === 'invalid_token') return setState({ kind: 'expired', message: data.error });
      setState({ kind: 'error', message: data.error || 'Something went wrong. Please try again.' });
    } catch {
      setState({ kind: 'error', message: 'No connection. Check your internet and try again.' });
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="p-4 flex items-center justify-between">
        <a href={loginPath} className="tap-target flex items-center gap-2 text-foreground hover:text-primary">
          <ArrowLeft className="h-5 w-5" />
          <span className="text-sm">Back to log in</span>
        </a>
        <a href="/" className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </a>
      </div>
      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-md p-8 space-y-6">
          {state.kind === 'done' ? (
            <div role="status" className="text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-7 w-7 text-primary" />
              </div>
              <h1 className="text-2xl font-bold">Password changed</h1>
              <p className="text-muted-foreground">Log in with your new password. For your safety, every device that was logged in has been logged out.</p>
              <Button asChild className="w-full"><a href={loginPath}>Log in</a></Button>
            </div>
          ) : state.kind === 'expired' ? (
            <div role="alert" className="text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto">
                <AlertTriangle className="h-7 w-7 text-destructive" />
              </div>
              <h1 className="text-2xl font-bold">This link doesn't work any more</h1>
              <p className="text-muted-foreground">{state.message} Links work once, for 1 hour.</p>
              <Button asChild className="w-full"><a href={forgotPath}>Send me a new link</a></Button>
            </div>
          ) : (
            <>
              <div className="text-center">
                <h1 className="text-2xl font-bold mb-2">Choose a new password</h1>
                <p className="text-muted-foreground">At least 8 characters. You'll use it to log in from now on.</p>
              </div>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input id="new-password" name="new-password" type={show ? 'text' : 'password'} autoComplete="new-password"
                      className="pl-10 pr-10" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
                    <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
                      className="absolute right-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-end pr-3 text-muted-foreground hover:text-foreground">
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {password && (
                    <div className="space-y-1" aria-live="polite">
                      <div className="flex gap-1" aria-hidden="true">
                        {[1, 2, 3, 4, 5].map((tick) => (
                          <div key={tick} className={`h-1 flex-1 rounded-full ${tick <= strength.score ? strength.color : 'bg-muted'}`} />
                        ))}
                      </div>
                      <p className="text-xs"><span className="font-medium">{strength.label}</span> <span className="text-muted-foreground">{strength.hint}</span></p>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Type it again</Label>
                  <Input id="confirm-password" name="confirm-password" type={show ? 'text' : 'password'} autoComplete="new-password"
                    value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
                </div>
                {(problem || state.kind === 'error') && (
                  <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    {problem ?? (state.kind === 'error' ? state.message : '')}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={state.kind === 'saving'}>
                  {state.kind === 'saving' ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving…</> : 'Save new password'}
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default ResetPassword;
