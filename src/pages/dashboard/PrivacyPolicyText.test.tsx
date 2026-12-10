import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { POLICY_VERSIONS } from '../../../api/_lib/policy-versions';
import { privacyConsentStatus } from '../../../api/_lib/consent-status';
import { PRIVACY_POLICY_VERSION } from '@/lib/policyVersion';

// Privacy policy 2026-12-11: screen names that exist in the app, and an
// honest list of what the browser keeps (it said "nothing is stored on the
// device ... except a session cookie", while trackers, the offline queue
// and the session copy live in localStorage and the service worker caches
// the app files). The text change is a new version, so everyone who
// accepted 2026-11-26 is asked again (consent gate, reason 'updated').

vi.mock('@/components/UserMenu', () => ({ default: () => null }));
vi.mock('@/hooks/usePublicPageMeta', () => ({ usePublicPageMeta: () => {} }));

import Privacy from './Privacy';

const text = () => render(<MemoryRouter initialEntries={['/privacy']}><Privacy /></MemoryRouter>).container.textContent ?? '';

describe('privacy policy text (version 2026-12-11)', () => {
  it('names the screens the app has', () => {
    const t = text();
    expect(t).not.toMatch(/Settings →/);
    expect(t).not.toMatch(/Medical History → Connected doctors/);
    expect(t).toContain('Visits → Your doctors');
    expect(t).toContain('Records → Share with doctor');
    expect(t).toContain('Me → Privacy & your data → "Download my data"');
    expect(t).toContain('Me → Privacy & your data → "Delete my account"');
  });

  it('describes what the browser really keeps instead of "nothing is stored on the device"', () => {
    const t = text();
    expect(t).not.toMatch(/Nothing is stored on the device/);
    expect(t).toMatch(/local storage/);
    expect(t).toMatch(/changes waiting to be sent while you are offline/);
    expect(t).toMatch(/last signed-in session/);
    expect(t).toMatch(/salted hash of it is kept, never the PIN itself/);
    expect(t).toMatch(/service worker/);
    expect(t).toMatch(/That cache does not hold your health data/);
    expect(t).toMatch(/one session cookie/);
  });

  it('is a new version, so an acceptance of 2026-11-26 must be given again', () => {
    expect(POLICY_VERSIONS.privacy_policy!.version).toBe('2026-12-11');
    expect(PRIVACY_POLICY_VERSION).toBe('2026-12-11');
    expect(privacyConsentStatus([{ version: '2026-11-26' }], POLICY_VERSIONS.privacy_policy!.version))
      .toEqual({ required: true, reason: 'updated' });
    expect(privacyConsentStatus([{ version: '2026-11-26' }, { version: '2026-12-11' }], POLICY_VERSIONS.privacy_policy!.version))
      .toEqual({ required: false, reason: null });
  });
});
