import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// A stable user object: a new one per render would re-run the load effect forever once a reading is saved.
const { authUser } = vi.hoisted(() => ({ authUser: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));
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

// Guideline audit 2026-12-19: "Stage 1 hypertension" is an AHA/ACC category,
// not an ACOG one, so pregnancy mode no longer uses it.
describe('BloodPressureTracker: 130-139 / 80-89 band', () => {
  it('pregnancy: "Above normal", not "Stage 1 hypertension"; ACOG PB 222 named with its edition', () => {
    render(<MemoryRouter><BloodPressureTracker mode="pregnancy" /></MemoryRouter>);
    logReading('134', '84');
    expect(screen.getAllByText('Above normal: mention it at your next check-up').length).toBeGreaterThan(0);
    expect(screen.queryByText('Stage 1 hypertension')).toBeNull();
    expect(screen.getByText(/ACOG Practice Bulletin 222, Gestational hypertension and preeclampsia \(2020\):/)).toBeInTheDocument();
    expect(screen.queryByText(/reaffirmed 2026/)).toBeNull();
  });
  it('menopause: keeps the AHA/ACC "Stage 1 hypertension" label', () => {
    render(<MemoryRouter><BloodPressureTracker mode="menopause" /></MemoryRouter>);
    logReading('134', '84');
    expect(screen.getAllByText('Stage 1 hypertension').length).toBeGreaterThan(0);
  });
});
