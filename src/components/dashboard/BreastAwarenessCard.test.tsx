import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

import BreastAwarenessCard from './BreastAwarenessCard';

describe('BreastAwarenessCard', () => {
  beforeEach(() => localStorage.clear());
  it('shows the NHS changes and keeps the reminder off until switched on', () => {
    render(<BreastAwarenessCard mode="menstrual-cycle" />);
    expect(screen.getByText(/A lump, swelling or thickening/)).toBeInTheDocument();
    const sw = screen.getByRole('switch', { name: /Monthly reminder on Home/ });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(JSON.parse(localStorage.getItem('womanie_breast_awareness_u1')!)).toEqual({ on: true, last: null });
    fireEvent.click(screen.getByRole('button', { name: /I checked today/ }));
    expect(JSON.parse(localStorage.getItem('womanie_breast_awareness_u1')!).last).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('not shown in pregnancy', () => {
    const { container } = render(<BreastAwarenessCard mode="pregnancy" />);
    expect(container).toBeEmptyDOMElement();
  });
});
