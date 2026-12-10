import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Heart, Trash2 } from 'lucide-react';
import { hasA11yProp } from './iconA11y';

// The test setup imports iconA11y, as App.tsx does in the app.
describe('decorative icons are hidden from screen readers by default (A11Y O6)', () => {
  it('a plain icon gets aria-hidden', () => {
    const { container } = render(<Heart className="h-4 w-4" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('h-4', 'w-4', 'lucide-heart');
  });

  it('an icon given a name, a role or an explicit aria-hidden is left alone', () => {
    render(<Heart role="img" aria-label="Favourite" />);
    expect(screen.getByRole('img', { name: 'Favourite' })).not.toHaveAttribute('aria-hidden');
    const { container } = render(<Heart aria-hidden={false} data-testid="shown" />);
    expect(container.querySelector('[data-testid="shown"]')).toHaveAttribute('aria-hidden', 'false');
  });

  it('an icon-only button keeps its name from aria-label', () => {
    render(<button type="button" aria-label="Delete scan"><Trash2 /></button>);
    expect(screen.getByRole('button', { name: 'Delete scan' })).toBeInTheDocument();
  });

  it('hasA11yProp matches aria-*, role and title only', () => {
    expect(hasA11yProp({ 'aria-label': 'x' })).toBe(true);
    expect(hasA11yProp({ role: 'img' })).toBe(true);
    expect(hasA11yProp({ title: 't' })).toBe(true);
    expect(hasA11yProp({ className: 'h-4' })).toBe(false);
  });
});
