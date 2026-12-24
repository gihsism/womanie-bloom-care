import { createContext, startTransition, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { syncAccountData } from '@/lib/account-data';
import { classifySessionResponse, clearCachedUser, readCachedUser, writeCachedUser, SESSION_CACHE_KEY, type SessionCheck } from '@/lib/sessionCache';

/** Coming back to a tab re-checks the session at most this often. */
export const RECHECK_MIN_MS = 60_000;

interface AuthUser {
  id: string;
  email?: string;
  name?: string;
  isAdmin?: boolean;
  hasPassword?: boolean;
  user_metadata?: {
    full_name?: string;
  };
  created_at?: string;
  /** No consent_log row for the current privacy-policy version (see ConsentGate). */
  consentRequired?: boolean;
  /** 'new' = never accepted; 'updated' = accepted an older version. */
  consentReason?: 'new' | 'updated' | null;
}

interface AuthContextType {
  user: AuthUser | null;
  session: { access_token: string } | null;
  loading: boolean;
  /** The server could not be reached: `user` is the last session confirmed on this device. */
  offline: boolean;
  /** Called by the consent screen once the server recorded her acceptance. */
  markConsentAccepted: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  offline: false,
  markConsentAccepted: () => {},
});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // The server confirmed a session in this tab (not just a cached copy).
    let signedInHere = false;

    const check = (request: Promise<Response>) =>
      request
        .then(r => classifySessionResponse(r), () => classifySessionResponse(null))
        .then(result => {
          if (cancelled) return;
          // A transition, not an urgent update: on a pre-rendered public page
          // the answer often arrives while the page's code is still loading,
          // and an urgent context change then makes React throw away the
          // ready-made page and draw it again (React error #421). As a
          // transition it waits until the page has been taken over.
          startTransition(() => apply(result));
        })
        .catch(() => { /* apply() never throws; keep the chain quiet */ })
        .finally(() => { if (!cancelled) startTransition(() => setLoading(false)); });

    const apply = (result: SessionCheck) => {
      if (result.kind === 'signed-in') {
        const data = result.user as {
          id: string; email?: string; name?: string; isAdmin?: boolean; hasPassword?: boolean;
          created_at?: string | null; consentRequired?: boolean; consentReason?: 'new' | 'updated' | null;
        };
        // Remembered so the login page can pre-fill it next time.
        try {
          if (data.email) localStorage.setItem('womanie_last_email', data.email);
          // Google-only accounts have no password: the login page then leads with Google.
          if (data.hasPassword === false) localStorage.setItem('womanie_last_method', 'google');
        } catch { /* storage blocked */ }
        const next: AuthUser = {
          id: data.id,
          email: data.email,
          name: data.name,
          isAdmin: Boolean(data.isAdmin),
          hasPassword: data.hasPassword !== false,
          created_at: data.created_at ?? undefined,
          consentRequired: data.consentRequired === true,
          consentReason: data.consentReason ?? null,
          user_metadata: { full_name: data.name },
        };
        // A re-check (tab shown again, another tab) that finds the same
        // user keeps the same object, so screens keyed on `user` do not
        // reload or reset what she is typing.
        setUser(u => (u && JSON.stringify(u) === JSON.stringify(next) ? u : next));
        setOffline(false);
        writeCachedUser(next);
        const firstConfirm = !signedInHere;
        signedInHere = true;
        // Bring device-only personal data into the account (only where
        // the account has nothing yet) and refresh the local copy from it.
        // Not before she accepted the privacy policy: copying health data
        // up to the server is processing she has not agreed to yet, so the
        // consent screen starts the sync once she ticks (markConsentAccepted).
        if (data.consentRequired !== true && firstConfirm) void syncAccountData(next.id);
      } else if (result.kind === 'signed-out') {
        // Only the server signs her out.
        clearCachedUser();
        setUser(null);
        setOffline(false);
        // Signed out while a page was open (another tab, expired session):
        // many screens keep what they loaded when the user goes away, so
        // leave for the login page with a full load that drops it all.
        if (signedInHere && !/^\/auth\//.test(window.location.pathname)) {
          window.location.assign('/auth/login');
        }
        signedInHere = false;
      } else {
        // Could not reach the server (offline, dead zone, server error):
        // keep the last confirmed session and show the offline banner.
        const cached = readCachedUser();
        if (cached) {
          setUser(u => u ?? cached);
          setOffline(true);
        }
      }
    };

    // Check session on mount. index.html already started this exact request
    // before the JS bundle downloaded (saves a full round trip on a cold
    // load over mobile data); use it once, else fetch as usual.
    const w = window as unknown as { __womanieMe?: Promise<Response> };
    const early = w.__womanieMe;
    w.__womanieMe = undefined;
    void check(early ?? fetch('/api/auth/me', { credentials: 'include' }));

    // Back online: confirm the saved session with the server.
    let lastCheck = Date.now();
    const recheck = () => {
      lastCheck = Date.now();
      void check(fetch('/api/auth/me', { credentials: 'include' }));
    };
    window.addEventListener('online', recheck);
    // Signed out in another tab, or the session ran out while this tab sat
    // in the background (QA 2026-12-24): the tab kept showing her data and
    // saves failed quietly with 401. Another tab's sign-out lands on a page
    // whose session check clears the saved session (storage event here);
    // coming back to the tab re-asks the server, at most once a minute.
    const onStorage = (e: StorageEvent) => {
      if (e.key === SESSION_CACHE_KEY && e.newValue === null) recheck();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > RECHECK_MIN_MS) recheck();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener('online', recheck);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const markConsentAccepted = useCallback(() => {
    setUser(u => (u ? { ...u, consentRequired: false, consentReason: null } : u));
    // The account sync held back until now (see the session check above).
    if (user?.id) void syncAccountData(user.id);
  }, [user?.id]);

  const session = user ? { access_token: user.id } : null;

  return (
    <AuthContext.Provider value={{ user, session, loading, offline, markConsentAccepted }}>
      {children}
    </AuthContext.Provider>
  );
};
