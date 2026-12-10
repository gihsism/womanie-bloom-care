import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { isDoctorAccount } from '@/lib/doctorAccount';

// /start: where the installed app opens (manifest start_url, vite.config.ts).
// Signed in: her dashboard (a doctor's account: the doctor portal), not the
// marketing page with "My Space" / "Go to Dashboard" (QA 2026-12-10).
// Signed out: the marketing page, as before. The website's "/" is
// unchanged. Offline, the last session on this phone counts as signed in.
export default function AppStart() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) { navigate('/', { replace: true }); return; }
    let live = true;
    void isDoctorAccount().then(doctor => {
      if (live) navigate(doctor ? '/doctor/dashboard' : '/dashboard', { replace: true });
    });
    return () => { live = false; };
  }, [user, loading, navigate]);

  return <div className="min-h-screen bg-background" aria-busy="true" />;
}
