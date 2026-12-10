import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const auth = { user: { id: 'u1' } };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
const toaster = { toast: vi.fn() };
vi.mock('@/hooks/use-toast', () => ({ useToast: () => toaster }));

import PregnancyWeightTracker from './PregnancyWeightTracker';

// QA 2026-12-10: the pregnancy weight card asked for her height again
// although she had entered it under Me > Profile, and "Edit setup" opened
// with both boxes empty (Save stayed off until she retyped both).
describe('PregnancyWeightTracker setup form', () => {
  beforeEach(() => window.localStorage.clear());

  it('takes her height from her profile, never her weight as pre-pregnancy weight', async () => {
    window.localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ heightCm: 168, weightKg: 61 }));
    render(<PregnancyWeightTracker dueDate={new Date(2027, 3, 20)} />);
    expect(await screen.findByDisplayValue('168')).toBeInTheDocument();
    expect((screen.getByLabelText('Pre-pregnancy weight') as HTMLInputElement).value).toBe('');
  });

  it('"Edit setup" opens with her saved numbers, not the profile height', async () => {
    window.localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ heightCm: 168 }));
    window.localStorage.setItem('womanie_preg_weight_setup_u1', JSON.stringify({ prePregKg: 60, heightCm: 170, unit: 'metric' }));
    render(<PregnancyWeightTracker dueDate={new Date(2027, 3, 20)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit setup' }));
    expect((screen.getByLabelText('Pre-pregnancy weight') as HTMLInputElement).value).toBe('60');
    expect((screen.getByLabelText('Height') as HTMLInputElement).value).toBe('170');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('with nothing saved anywhere, the boxes stay empty', () => {
    render(<PregnancyWeightTracker dueDate={new Date(2027, 3, 20)} />);
    expect((screen.getByLabelText('Height') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Pre-pregnancy weight') as HTMLInputElement).value).toBe('');
  });
});
