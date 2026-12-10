import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

import BloodPressureTracker from './BloodPressureTracker';

function logReading(sys: string, dia: string) {
  fireEvent.change(screen.getByLabelText('Systolic'), { target: { value: sys } });
  fireEvent.change(screen.getByLabelText('Diastolic'), { target: { value: dia } });
  fireEvent.click(screen.getByText('Log'));
}

beforeEach(() => { toast.mockClear(); window.localStorage.clear(); });

describe('BloodPressureTracker', () => {
  it('refuses a reading whose bottom number is not below the top one (swapped boxes)', () => {
    render(<MemoryRouter><BloodPressureTracker mode="pregnancy" /></MemoryRouter>);
    logReading('80', '120');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Numbers look swapped' }));
    expect(window.localStorage.length).toBe(0);
  });
});
