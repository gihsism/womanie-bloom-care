import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { addDays, format } from 'date-fns';

// QA 2026-12-21: the trimester line and Edit > "Set by week".

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('./KickCounter', () => ({ default: () => null }));
vi.mock('./ContractionTimer', () => ({ default: () => null }));
vi.mock('./HospitalBagChecklist', () => ({ default: () => null }));
vi.mock('./BirthPlanCard', () => ({ default: () => null }));
vi.mock('./GuidesSection', () => ({ default: () => null }));
vi.mock('./BabyImage3DOverlay', () => ({ default: () => null }));

import PregnancyTracker from './PregnancyTracker';

const today = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
/** Due date for "W weeks + D days" today. */
const dueAt = (w: number, d: number) => addDays(today, 280 - (w * 7 + d));

describe('PregnancyTracker trimester line (ACOG FAQ156)', () => {
  it('13+3 is still the first trimester (it said second)', () => {
    render(<PregnancyTracker dueDate={dueAt(13, 3)} onSetDueDate={() => {}} />);
    expect(screen.getByText(/days to go · first trimester/)).toBeInTheDocument();
  });
  it('27+2 is still the second trimester (it said third)', () => {
    render(<PregnancyTracker dueDate={dueAt(27, 2)} onSetDueDate={() => {}} />);
    expect(screen.getByText(/days to go · second trimester/)).toBeInTheDocument();
  });
});

describe('PregnancyTracker Edit > Set by week', () => {
  it('saving the prefilled week unchanged does not move her due date', () => {
    const onSet = vi.fn();
    render(<PregnancyTracker dueDate={dueAt(20, 5)} onSetDueDate={onSet} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    expect(screen.getByLabelText('Current Week of Pregnancy (1-42)')).toHaveValue(20);
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(onSet).not.toHaveBeenCalled();
  });
  it('a new week sets N+0 today', () => {
    const onSet = vi.fn();
    render(<PregnancyTracker dueDate={dueAt(20, 5)} onSetDueDate={onSet} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    fireEvent.change(screen.getByLabelText('Current Week of Pregnancy (1-42)'), { target: { value: '22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(format(onSet.mock.calls[0][0], 'yyyy-MM-dd')).toBe(format(dueAt(22, 0), 'yyyy-MM-dd'));
  });
});
