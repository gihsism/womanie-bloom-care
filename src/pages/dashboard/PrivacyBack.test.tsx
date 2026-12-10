import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

// QA 2026-12-10: the Privacy page's Back went to Home. She opens it from
// Me → Privacy & your data, so Back goes there.

vi.mock('@/components/UserMenu', () => ({ default: () => null }));
vi.mock('@/hooks/usePublicPageMeta', () => ({ usePublicPageMeta: () => {} }));

import Privacy from './Privacy';

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname}{l.hash}</p>;
}

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/dashboard/privacy" element={<Privacy />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

describe('Privacy page Back', () => {
  it('in the app: back to Me → Privacy & your data, not Home', () => {
    at('/dashboard/privacy');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('where').textContent).toBe('/dashboard/settings#privacy');
  });

  it('public /privacy: back to the start page', () => {
    at('/privacy');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('where').textContent).toBe('/');
  });
});
