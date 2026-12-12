import { useState, useEffect } from 'react';
import { isNativeApp } from '@/lib/platform';
import { useNavigate } from 'react-router-dom';
import { usePublicPageMeta } from '@/hooks/usePublicPageMeta';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowLeft, Loader2, Eye, EyeOff, Mail, Lock, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { scorePassword } from '@/lib/password-strength';
import { PRIVACY_POLICY_VERSION } from '@/lib/policyVersion';

const PatientSignUp = () => {
  usePublicPageMeta('/auth/signup');
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Required by the server and recorded in consent_log, in the same
  // transaction as the account, with the policy version (migration 024).
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);

  const strength = scorePassword(password);

  useEffect(() => {
    if (!loading && user) navigate('/welcome', { replace: true });
  }, [user, loading, navigate]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    if (!acceptPrivacy) {
      toast({ variant: 'destructive', title: 'Please accept the privacy policy', description: 'Tick the box to confirm you have read it.' });
      return;
    }
    if (password.length < 8) {
      toast({ variant: 'destructive', title: 'Password too short', description: 'Must be at least 8 characters' });
      return;
    }
    setIsLoading(true);

    try {
      const resp = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name, acceptPrivacyPolicy: acceptPrivacy, privacyPolicyVersion: PRIVACY_POLICY_VERSION }),
        credentials: 'include',
      });
      const data = await resp.json();

      if (!resp.ok) {
        toast({ variant: 'destructive', title: 'Sign up failed', description: data.error });
        return;
      }

      window.location.href = '/welcome';
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Something went wrong' });
    } finally {
      setIsLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="p-4 flex items-center justify-between">
        <a href="/auth/select-type" className="tap-target flex items-center gap-2 text-foreground hover:text-primary">
          <ArrowLeft className="h-5 w-5" />
          <span className="text-sm">Back</span>
        </a>
        <a href="/" className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </a>
      </div>
      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-md p-8 space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-2">Create your account</h1>
            <p className="text-muted-foreground">Free. Takes about a minute.</p>
          </div>

          <form onSubmit={handleSignUp} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Full Name</Label>
              <div className="relative">
                <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="name" type="text" placeholder="Your name" className="pl-10" value={name} onChange={e => setName(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="email" type="email" placeholder="your@email.com" className="pl-10" value={email} onChange={e => setEmail(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input id="password" type={showPassword ? 'text' : 'password'} placeholder="At least 8 characters" className="pl-10 pr-10" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-0 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-end pr-3 text-muted-foreground hover:text-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {password && (
                <div className="space-y-1">
                  <div className="flex gap-1" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((tick) => (
                      <div
                        key={tick}
                        className={`h-1 flex-1 rounded-full ${
                          tick <= strength.score ? strength.color : 'bg-muted'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs flex items-center justify-between" role="status">
                    <span className="font-medium">{strength.label}</span>
                    <span className="text-muted-foreground">{strength.hint}</span>
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-start gap-2">
              <Checkbox id="accept-privacy" checked={acceptPrivacy} onCheckedChange={v => setAcceptPrivacy(v === true)} className="mt-0.5" />
              <Label htmlFor="accept-privacy" className="text-xs font-normal leading-relaxed text-muted-foreground">
                I have read the <a href="/privacy" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">privacy policy</a> and agree that Womanie stores and processes my health information as it describes.
              </Label>
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creating account...</> : 'Create Account'}
            </Button>
          </form>

          {!isNativeApp() && (
            <>
              <div className="relative">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">or</span></div>
              </div>
  
              <Button variant="outline" size="lg" className="w-full gap-3" onClick={() => { window.location.href = '/api/auth/google'; }}>
                <svg className="h-5 w-5" viewBox="0 0 24 24"><path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                Continue with Google
              </Button>
            </>
          )}

          <p className="text-center text-sm text-muted-foreground">
            Already have an account? <a href="/auth/login" className="text-primary underline underline-offset-2 font-medium">Log In</a>
          </p>
          <p className="text-center text-xs text-muted-foreground mt-2">
            Are you a doctor? <a href="/auth/doctor-signup" className="text-primary underline underline-offset-2">Doctor sign up</a>
          </p>
        </Card>
      </div>
    </div>
  );
};

export default PatientSignUp;
