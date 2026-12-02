// Me -> Calendar: the links that add her private Womanie calendar to Apple,
// Google and other calendar apps, and the calls to /api/me/calendar-feed.
// The feed itself is built on the server (api/_lib/calendar-feed.ts).

import {
  DEFAULT_CALENDAR_PREFS, type CalendarPrefs,
} from '../../api/_lib/calendar-prefs';

export { DEFAULT_CALENDAR_PREFS, type CalendarPrefs };

export interface FeedLinks {
  /** https link: Outlook ("Subscribe from web"), Thunderbird, any app that takes a URL. */
  https: string;
  /** webcal:// opens Apple Calendar's subscribe dialog on iPhone, iPad and Mac. */
  webcal: string;
  /** Google Calendar's "add by URL" page with the link filled in. */
  google: string;
}

export function feedLinks(origin: string, token: string): FeedLinks {
  const https = `${origin.replace(/\/+$/, '')}/api/calendar/feed?token=${encodeURIComponent(token)}`;
  const webcal = https.replace(/^https?:\/\//, 'webcal://');
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}

/**
 * The link is shown only on the device that made it (only a one-way hash
 * is stored on the server). It is kept in this browser so she can add it
 * to a second calendar later; "Delete my account" clears it with her other
 * local data (the key carries her id, see lib/clearDeviceData.ts).
 */
export const FEED_LINK_KEY = (userId: string) => `womanie_calendar_feed_${userId}`;

export function readStoredToken(userId: string): string | null {
  try { return localStorage.getItem(FEED_LINK_KEY(userId)); } catch { return null; }
}
export function storeToken(userId: string, token: string | null): void {
  try {
    if (token) localStorage.setItem(FEED_LINK_KEY(userId), token);
    else localStorage.removeItem(FEED_LINK_KEY(userId));
  } catch { /* storage blocked: the link just isn't remembered */ }
}

export interface FeedState {
  available: boolean;
  enabled: boolean;
  prefs: CalendarPrefs;
  last_fetched_at: string | null;
}

async function call(body?: object): Promise<FeedState & { token?: string }> {
  const resp = await fetch('/api/me/calendar-feed', body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  if (resp.status === 503) return { available: false, enabled: false, prefs: DEFAULT_CALENDAR_PREFS, last_fetched_at: null };
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  return { available: true, last_fetched_at: null, ...data };
}

export const loadFeed = () => call();
export const newFeedLink = (action: 'enable' | 'reset') => call({ action });
export const turnOffFeed = () => call({ action: 'disable' });
export const saveFeedPrefs = (prefs: Partial<CalendarPrefs>) => call({ action: 'prefs', prefs });
