import type React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { addDays, format } from 'date-fns';

// QA 2026-12-21: the trimester line and Edit > "Set by week".

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('./KickCounter', () => ({ default: () => null }));
vi.mock('./ContractionTimer', () => ({ default: () => null }));
vi.mock('./HospitalBagChecklist', () => ({ default: () => null }));
vi.mock('./BirthPlanCard', () => ({ default: () => null }));
// Guides rendered open, so the week text and milestones are in the page.
vi.mock('./GuidesSection', () => ({ default: ({ children }: { children?: React.ReactNode }) => <>{children}</> }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit due date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    expect(screen.getByLabelText('Current Week of Pregnancy (1-42)')).toHaveValue(20);
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(onSet).not.toHaveBeenCalled();
  });
  it('a new week sets N+0 today', () => {
    const onSet = vi.fn();
    render(<PregnancyTracker dueDate={dueAt(20, 5)} onSetDueDate={onSet} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit due date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    fireEvent.change(screen.getByLabelText('Current Week of Pregnancy (1-42)'), { target: { value: '22' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(format(onSet.mock.calls[0][0], 'yyyy-MM-dd')).toBe(format(dueAt(22, 0), 'yyyy-MM-dd'));
  });
  it('a week outside 1-42 is refused with a visible message; the dialog stays open, nothing saved', () => {
    const onSet = vi.fn();
    render(<PregnancyTracker dueDate={dueAt(20, 5)} onSetDueDate={onSet} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit due date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    const input = screen.getByLabelText('Current Week of Pregnancy (1-42)');
    fireEvent.change(input, { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(onSet).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a week from 1 to 42.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('an unchanged prefilled week 43 (past the due date) does not move the due date', () => {
    const onSet = vi.fn();
    render(<PregnancyTracker dueDate={dueAt(43, 2)} onSetDueDate={onSet} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit due date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Set by Week' }));
    expect(screen.getByLabelText('Current Week of Pregnancy (1-42)')).toHaveValue(43);
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(onSet).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('PregnancyTracker first-trimester wording at weeks 12-15', () => {
  it('week 14 no longer says "End of the first trimester"; the second-trimester milestone is at 14', () => {
    render(<PregnancyTracker dueDate={dueAt(14, 1)} onSetDueDate={() => {}} />);
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('End of the first trimester.');
    expect(text).not.toContain('End of First Trimester');
    expect(text).toContain('ends at 13 weeks 6 days');
    expect(text).not.toMatch(/First-trimester ending/i);
    expect(text).toMatch(/Second Trimester Begins/);
  });
});
