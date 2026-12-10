import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10: Help sent her to "Settings → Download my data". The tab
// is "Me" (Privacy & your data). The Privacy page had the same old paths;
// they were fixed with policy version 2026-12-11 (PrivacyPolicyText.test.tsx).

vi.mock('@/components/UserMenu', () => ({ default: () => null }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));

import Help from './Help';

describe('Help names the screens the app has', () => {
  it('download and delete live under Me → Privacy & your data', () => {
    const { container } = render(<MemoryRouter><Help /></MemoryRouter>);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/Settings →/);
    expect(text).toMatch(/Me → Privacy & your data → "Download my data"/);
    expect(text).toMatch(/Me → Privacy & your data → "Delete my account"/);
  });
});
