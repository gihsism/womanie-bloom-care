// The last confirmed session, kept on the device so a signed-in user who
// opens the app without a connection stays in the app (with the offline
// banner) instead of being sent to the login page.
//
// Only the server can sign her out: /api/auth/me answering "no user"
// (200 { user: null }, what it sends for a missing, expired or revoked
// session) or a 401/403 clears the copy. A failed request, a server error
// or a reply that isn't the API's JSON (a captive portal, a dead zone) is
// "could not check": the saved session is used until the next check.

export const SESSION_CACHE_KEY = 'womanie_session_cache';

export interface CachedUser {
  id: string;
  email?: string;
  name?: string;
  isAdmin?: boolean;
  hasPassword?: boolean;
  created_at?: string;
  consentRequired?: boolean;
  consentReason?: 'new' | 'updated' | null;
  user_metadata?: { full_name?: string };
}

export type SessionCheck =
  | { kind: 'signed-in'; user: Record<string, unknown> }
  | { kind: 'signed-out' }
  | { kind: 'unreachable' };

/** What a /api/auth/me attempt means. `response` is null when fetch itself failed. */
export async function classifySessionResponse(response: Response | null): Promise<SessionCheck> {
  if (!response) return { kind: 'unreachable' };
  if (response.status === 401 || response.status === 403) return { kind: 'signed-out' };
  // Older mocks/fetch shims may omit ok/status: treat as a normal reply.
  if (typeof response.status === 'number' && response.status >= 500) return { kind: 'unreachable' };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { kind: 'unreachable' };
  }
  if (!data || typeof data !== 'object' || !('user' in data)) return { kind: 'unreachable' };
  const user = (data as { user: unknown }).user;
  if (user && typeof user === 'object' && typeof (user as { id?: unknown }).id === 'string') {
    return { kind: 'signed-in', user: user as Record<string, unknown> };
  }
  return { kind: 'signed-out' };
}

export function readCachedUser(): CachedUser | null {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as CachedUser;
    return u && typeof u.id === 'string' ? u : null;
  } catch {
    return null;
  }
}

export function writeCachedUser(user: CachedUser): void {
  try { localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(user)); } catch { /* storage blocked */ }
}

export function clearCachedUser(): void {
  try { localStorage.removeItem(SESSION_CACHE_KEY); } catch { /* storage blocked */ }
}
