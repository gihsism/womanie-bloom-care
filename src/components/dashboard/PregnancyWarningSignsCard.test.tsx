import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

import PregnancyWarningSignsCard from './PregnancyWarningSignsCard';

describe('PregnancyWarningSignsCard', () => {
  beforeEach(() => localStorage.clear());
  it('lists the signs, 144, and saves the maternity unit number for one-tap calling', () => {
    render(<PregnancyWarningSignsCard week={30} />);
    expect(screen.getByText('Bleeding from the vagina')).toBeInTheDocument();
    expect(screen.getByText(/Itching, especially on your hands and feet/)).toBeInTheDocument();
    expect(screen.getByTestId('pregnancy-144').textContent).toMatch(/^Call 144 straight away with chest pain, sudden difficulty breathing/);
    fireEvent.click(screen.getByRole('button', { name: /Save my maternity unit's number/ }));
    fireEvent.change(screen.getByLabelText('Maternity unit phone number'), { target: { value: '044 123 45 67' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('link', { name: /Call my maternity unit/ })).toHaveAttribute('href', 'tel:0441234567');
    expect(JSON.parse(localStorage.getItem('womanie_maternity_phone_u1')!)).toEqual({ phone: '044 123 45 67' });
  });
  it('refuses something that is not a phone number', () => {
    render(<PregnancyWarningSignsCard week={8} />);
    expect(screen.getByText(/Before about 12 weeks/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save my maternity unit's number/ }));
    fireEvent.change(screen.getByLabelText('Maternity unit phone number'), { target: { value: 'hospital' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('does not look like a phone number');
  });
});
