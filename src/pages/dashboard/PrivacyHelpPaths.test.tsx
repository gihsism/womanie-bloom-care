import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-10: Privacy and Help sent her to "Settings → Download my
// data" and "Medical History → Connected doctors". The app has no screen
// by either name any more: the tab is "Me" (Privacy & your data) and the
// doctors she shares with are under Visits → Your doctors.

vi.mock('@/components/UserMenu', () => ({ default: () => null }));
vi.mock('@/hooks/usePublicPageMeta', () => ({ usePublicPageMeta: () => {} }));
vi.mock('@/hooks/usePageTitle', () => ({ usePageTitle: () => {} }));

import Privacy from './Privacy';
import Help from './Help';

describe('Privacy and Help name the screens the app has', () => {
  it.each([['Privacy', Privacy], ['Help', Help]])('%s', (_name, Page) => {
    const { container } = render(<MemoryRouter><Page /></MemoryRouter>);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/Settings →|Medical History →/);
    expect(text).toMatch(/Me → Privacy & your data → "?Download my data/);
    expect(text).toMatch(/Me → Privacy & your data → "?Delete my account/);
  });

  it('Privacy says where to revoke a doctor', () => {
    const { container } = render(<MemoryRouter><Privacy /></MemoryRouter>);
    expect(container.textContent).toContain('You can revoke at any time from Visits → Your doctors.');
  });
});
