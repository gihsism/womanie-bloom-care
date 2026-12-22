import { describe, it, expect } from 'vitest';
import { forgetPushSubscription, ownPushSubscription, pushSupport, syncPushTimeZone, urlBase64ToUint8Array, type PushEnv } from './push';

const env = (o: Partial<PushEnv> = {}): PushEnv => ({
  isNative: false, isIOS: false, standalone: false, hasPushApi: true, permission: 'default', ...o,
});

describe('pushSupport', () => {
  it('desktop/Android browser with Push API can opt in', () => {
    expect(pushSupport(env())).toBe('ok');
  });
  it('iPhone in a Safari tab must install to the Home Screen first', () => {
    expect(pushSupport(env({ isIOS: true }))).toBe('ios-install');
    expect(pushSupport(env({ isIOS: true, hasPushApi: false }))).toBe('ios-install');
  });
  it('installed iPhone app (16.4+) can opt in; older iOS without Push API gets the install hint', () => {
    expect(pushSupport(env({ isIOS: true, standalone: true }))).toBe('ok');
    expect(pushSupport(env({ isIOS: true, standalone: true, hasPushApi: false }))).toBe('ios-install');
  });
  it('native shell, unsupported browser and blocked permission', () => {
    expect(pushSupport(env({ isNative: true }))).toBe('native-app');
    expect(pushSupport(env({ hasPushApi: false }))).toBe('unsupported');
    expect(pushSupport(env({ permission: 'denied' }))).toBe('denied');
  });
});

describe('urlBase64ToUint8Array', () => {
  it('decodes base64url without padding', () => {
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([0xfb, 0xff]);
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
  });
});

describe('syncPushTimeZone', () => {
  const sub = { endpoint: 'https://push.example/A', toJSON: () => ({ endpoint: 'https://push.example/A', keys: { p256dh: 'k', auth: 'a' } }) } as unknown as PushSubscription;
  const fake = (saved: Record<string, unknown>) => {
    const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify(init?.method === 'POST' ? { subscribed: true } : saved), { status: 200 });
    }) as typeof fetch;
    return { f, calls };
  };

  it("saves the phone's new zone, keeping her reminder choices", async () => {
    const { f, calls } = fake({ subscribed: true, timezone: 'Europe/Zurich', prefs: { period: false } });
    expect(await syncPushTimeZone(sub, 'America/New_York', f)).toBe('updated');
    expect(calls.map(c => c.method)).toEqual(['GET', 'POST']);
    expect(calls[1].url).toBe('/api/push/subscription');
    expect(calls[1].body).toMatchObject({ timezone: 'America/New_York', prefs: { period: false, medicine: true }, subscription: { endpoint: 'https://push.example/A' } });
  });

  it('writes nothing when the zone is unchanged or this device is not subscribed', async () => {
    const same = fake({ subscribed: true, timezone: 'Europe/Zurich', prefs: {} });
    expect(await syncPushTimeZone(sub, 'Europe/Zurich', same.f)).toBe('unchanged');
    expect(same.calls.map(c => c.method)).toEqual(['GET']);
    const off = fake({ subscribed: false });
    expect(await syncPushTimeZone(sub, 'America/New_York', off.f)).toBe('off');
    expect(off.calls.map(c => c.method)).toEqual(['GET']);
  });
});

describe('push subscription on "Delete my account"', () => {
  const makeSub = () => {
    let unsubscribed = 0;
    const sub = { endpoint: 'https://push.example/A', unsubscribe: async () => { unsubscribed++; return true; } } as unknown as PushSubscription;
    return { sub, count: () => unsubscribed };
  };

  it('picks the browser subscription when it is registered to her account', async () => {
    const { sub } = makeSub();
    expect(await ownPushSubscription(50, async () => sub, async () => ({ period: true } as never))).toBe(sub);
  });

  it("leaves a subscription saved by another account on this browser alone", async () => {
    const { sub } = makeSub();
    expect(await ownPushSubscription(50, async () => sub, async () => null)).toBeNull();
  });

  it('never waits long: a hung service worker or request counts as "none"', async () => {
    const hang = () => new Promise<never>(() => undefined);
    expect(await ownPushSubscription(20, hang, async () => null)).toBeNull();
    const { sub } = makeSub();
    expect(await ownPushSubscription(20, async () => sub, hang)).toBeNull();
  });

  it('unsubscribes the browser after the deletion, and tolerates nothing to do', async () => {
    const { sub, count } = makeSub();
    expect(await forgetPushSubscription(sub, 50)).toBe(true);
    expect(count()).toBe(1);
    expect(await forgetPushSubscription(null)).toBe(false);
    const broken = { unsubscribe: async () => { throw new Error('x'); } } as unknown as PushSubscription;
    expect(await forgetPushSubscription(broken, 50)).toBe(false);
  });
});
