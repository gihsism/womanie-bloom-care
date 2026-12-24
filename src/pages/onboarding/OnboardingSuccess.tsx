import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Sparkles, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { useAuth } from '@/contexts/AuthContext';
import { commitOnboarding } from '@/lib/onboarding-commit';
import { usePageTitle } from '@/hooks/usePageTitle';

const OnboardingSuccess = () => {
  const navigate = useNavigate();
  const { data, resetOnboarding } = useOnboarding();
  const { user, loading } = useAuth();
  const [committing, setCommitting] = useState(false);
  // false = a write failed (offline / server error): say so, keep her
  // answers and offer Try again, instead of "You're set up" (QA 2026-12-24).
  const [saved, setSaved] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Persist on mount: everything the user just entered is in the
  // onboarding context. Without this, resetOnboarding() in
  // handleStartExploring would wipe the localStorage cache without
  // ever writing to the database, so the user would land on a blank
  // dashboard that ignored their answers.
  const didCommit = useRef(-1);
  useEffect(() => {
    if (!user?.id || didCommit.current === attempt) return;
    didCommit.current = attempt;
    setCommitting(true);
    commitOnboarding(user, data)
      .then(ok => setSaved(ok))
      .catch((e) => { console.error('Onboarding commit failed', e); setSaved(false); })
      .finally(() => setCommitting(false));
  }, [user, data, attempt]);

  // Signed out (session ended mid-way): nothing can be saved yet. The
  // answers stay on this device until she signs in again.
  const signedOut = !loading && !user;
  const failed = saved === false || signedOut;
  // The tab title follows the page: never "You're set up" while unsaved.
  usePageTitle(failed ? 'Answers not saved yet' : committing || saved === null ? 'Saving your answers' : "You're set up");

  const handleStartExploring = () => {
    resetOnboarding();
    navigate('/dashboard', { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="p-4 flex justify-center border-b border-border">
        <button type="button" onClick={() => { window.location.href = '/'; }} className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </button>
      </div>
      <div className="flex-1 flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center space-y-6">
        {/* Success icon */}
        <div className="flex justify-center">
          <div className="w-20 h-20 rounded-full bg-green-100 dark:bg-green-900/20 flex items-center justify-center">
            <CheckCircle2 className="h-10 w-10 text-green-600 dark:text-green-400" />
          </div>
        </div>

        {/* Sparkles */}
        <div className="flex justify-center gap-2">
          <Sparkles className="h-5 w-5 text-secondary" aria-hidden="true" />
          <Sparkles className="h-6 w-6 text-primary" aria-hidden="true" />
          <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
        </div>

        {/* Text */}
        <div className="space-y-2">
          <h1 className="text-3xl font-bold">{failed ? "Your answers aren't saved yet" : "You're set up"}</h1>
          <p className="text-muted-foreground" role={failed ? 'alert' : undefined}>
            {signedOut
              ? 'You are signed out, so nothing could be saved. Sign in again and go through the setup questions once more: your answers are kept on this device.'
              : failed
                ? "We couldn't save your answers just now. They are kept on this device. Check your connection and try again."
                : 'Home now shows your stage. Add a lab report whenever you have one.'}
          </p>
        </div>

        {/* CTA */}
        <div className="space-y-3 pt-2">
          {signedOut ? (
            <Button className="w-full text-base py-5" onClick={() => navigate('/auth/login')}>
              Sign in
            </Button>
          ) : saved === false && !committing ? (
            <Button className="w-full text-base py-5" onClick={() => setAttempt(a => a + 1)}>
              Try again
            </Button>
          ) : (
          <Button
            className="w-full text-base py-5"
            onClick={handleStartExploring}
            disabled={committing}
          >
            {committing ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Saving your answers…
              </>
            ) : (
              <>
                Go to Home
                <ArrowRight className="h-4 w-4 ml-2" />
              </>
            )}
          </Button>
          )}
          {/* Hidden while unsaved: leaving here would lose Try again. */}
          {!failed && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => { resetOnboarding(); navigate('/welcome', { replace: true }); }}
            >
              Show me around first
            </Button>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};

export default OnboardingSuccess;
