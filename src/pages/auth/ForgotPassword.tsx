import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Mail, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePageTitle } from '@/hooks/usePageTitle';

// "Forgot password?" from either login page. Emails a one-hour link
// (api/_routes/auth/forgot-password.ts). The answer never says whether an
// account exists. ?doctor=1 = came from the doctor login: the link and the
// Back arrow lead back there.

export const SUPPORT_MAILTO = 'mailto:support@womanie.info?subject=Password%20reset';

type State =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent'; email: string }
  | { kind: 'error'; message: string; support?: boolean };

const ForgotPassword = () => {
  usePageTitle('Forgot password');
  const [params] = useSearchParams();
  const doctor = params.get('doctor') === '1';
  const loginPath = doctor ? '/auth/doctor-login' : '/auth/login';
  const location = useLocation();
  const [email, setEmail] = useState(() => (location.state as { email?: string } | null)?.email ?? '');
  const [state, setState] = useState<State>({ kind: 'idle' });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!value) return;
    setState({ kind: 'sending' });
    try {
      const resp = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value, doctor }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) return setState({ kind: 'sent', email: value });
      setState({
        kind: 'error',
        message: data.error || 'Something went wrong. Please try again.',
        support: data.fallback === 'support' || resp.status === 429,
      });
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
          {state.kind === 'sent' ? (
            <div role="status" className="text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
                <MailCheck className="h-7 w-7 text-primary" />
              </div>
              <h1 className="text-2xl font-bold">Check your email</h1>
              <p className="text-muted-foreground">
                If an account exists for <b className="font-medium text-foreground break-all">{state.email}</b>, a link to choose a new
                password is on its way. It works for 1 hour.
              </p>
              <p className="text-sm text-muted-foreground">Nothing after a few minutes? Look in your spam folder, or try again.</p>
              <div className="flex flex-col gap-2">
                <Button asChild><a href={loginPath}>Back to log in</a></Button>
                <Button variant="ghost" onClick={() => setState({ kind: 'idle' })}>Use a different email</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="text-center">
                <h1 className="text-2xl font-bold mb-2">Forgot your password?</h1>
                <p className="text-muted-foreground">Enter the email you log in with. We'll send you a link to choose a new password.</p>
              </div>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input id="email" name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none"
                      placeholder="your@email.com" className="pl-10" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
                  </div>
                </div>
                {state.kind === 'error' && (
                  <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm space-y-1">
                    <p>{state.message}</p>
                    {state.support && (
                      <p><a href={SUPPORT_MAILTO} className="text-primary underline underline-offset-2">Write to support</a></p>
                    )}
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={state.kind === 'sending'}>
                  {state.kind === 'sending' ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Sending…</> : 'Send me a link'}
                </Button>
              </form>
              <p className="text-center text-sm text-muted-foreground">
                Remembered it? <a href={loginPath} className="text-primary underline underline-offset-2 font-medium">Log in</a>
              </p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default ForgotPassword;
