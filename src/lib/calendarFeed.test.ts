import { describe, it, expect } from 'vitest';
import { feedLinks, FEED_LINK_KEY } from './calendarFeed';
import { clearDeviceDataFor } from './clearDeviceData';

describe('calendar feed links', () => {
  const l = feedLinks('https://womanie.info/', 'AbC_-123');

  it('https for Outlook and others, webcal for Apple', () => {
    expect(l.https).toBe('https://womanie.info/api/calendar/feed?token=AbC_-123');
    expect(l.webcal).toBe('webcal://womanie.info/api/calendar/feed?token=AbC_-123');
  });

  it('Google gets the webcal link, fully encoded in cid', () => {
    expect(l.google).toBe('https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fwomanie.info%2Fapi%2Fcalendar%2Ffeed%3Ftoken%3DAbC_-123');
    expect(decodeURIComponent(new URL(l.google).searchParams.get('cid')!)).toBe(l.webcal);
  });

  it('the remembered link is erased with her other device data', () => {
    const store = new Map<string, string>();
    const fake = {
      get length() { return store.size; },
      key: (i: number) => [...store.keys()][i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => store.clear(),
    } as Storage;
    const g = globalThis as { localStorage?: Storage };
    const before = g.localStorage;
    g.localStorage = fake;
    try {
      fake.setItem(FEED_LINK_KEY('u42'), 'secret');
      clearDeviceDataFor('u42');
      expect(fake.getItem(FEED_LINK_KEY('u42'))).toBeNull();
    } finally {
      g.localStorage = before;
    }
  });
});
