import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';

const authUser = { id: 'u1' };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/account-data', () => ({ useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }), pushAccountData: vi.fn() }));

import PregnancyVaccinations from './PregnancyVaccinations';

// Due 15 Jan 2027 (RSV fits, so all four rows show).
const DUE = new Date(2027, 0, 15);
const tdapRow = () => within(screen.getByText('Tdap').closest('li') as HTMLElement);

describe('PregnancyVaccinations: whooping cough on the Swiss plan', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows the Swiss window: ideally weeks 13-26, catch-up until 2 weeks before the due date', () => {
    vi.setSystemTime(new Date(2026, 8, 1)); // week 21
    render(<PregnancyVaccinations dueDate={DUE} />);
    expect(tdapRow().getByText(/Ideally weeks 13–26; catch-up until 2 weeks before the due date/)).toBeInTheDocument();
    expect(tdapRow().getByText('Due now')).toBeInTheDocument();
  });

  it('week 37 is still a catch-up dose (it said "window passed" from week 37 before)', () => {
    vi.setSystemTime(new Date(2026, 11, 31)); // week 37
    render(<PregnancyVaccinations dueDate={DUE} />);
    expect(tdapRow().getByText('Due now: catch-up dose')).toBeInTheDocument();
  });

  it('from 2 weeks before the due date: ask your doctor or midwife', () => {
    vi.setSystemTime(new Date(2027, 0, 1)); // week 38
    render(<PregnancyVaccinations dueDate={DUE} />);
    expect(tdapRow().getByText(/Window passed — ask your doctor or midwife/)).toBeInTheDocument();
  });
});

// Guideline audit 2026-12-19: the RSV advice now rests on the BAG RSV
// "Update 2026" (BAG-Bulletin 2026, 1, 29 Sep 2026), which replaced the
// 2025 bulletin; the advice itself did not change.
describe('PregnancyVaccinations: sources line', () => {
  it('cites the current BAG RSV bulletin, not the 2025 ones', () => {
    render(<PregnancyVaccinations dueDate={DUE} />);
    const ref = screen.getByText(/Reference: ACOG 2026/);
    expect(ref.textContent).toContain('BAG-Bulletin 2026, 1, Update 2026 of 29 September 2026');
    expect(ref.textContent).not.toContain('35 and 36/2025');
  });
});
