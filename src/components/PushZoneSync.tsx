import { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';

// Keeps the time zone saved for this device's phone reminders in step with
// the phone (she flew from Zurich to New York: her pill reminder should come
// at 21:00 New York time). Runs when the app opens and when it comes back to
// the front; does nothing unless reminders are on for this device. The push
// helpers load lazily so they stay out of the first-paint bundle. Renders nothing.
export function PushZoneSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    const run = () => {
      void import('@/lib/push').then(m => m.syncPushTimeZoneOnOpen()).catch(() => undefined);
    };
    run();
    const onBack = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onBack);
    return () => document.removeEventListener('visibilitychange', onBack);
  }, [userId]);

  return null;
}
