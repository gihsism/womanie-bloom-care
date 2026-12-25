import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { addDays } from 'date-fns';

// "End / Reset Pregnancy Tracking" used to clear her due date on one tap.

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('./KickCounter', () => ({ default: () => null }));
vi.mock('./ContractionTimer', () => ({ default: () => null }));
vi.mock('./HospitalBagChecklist', () => ({ default: () => null }));
vi.mock('./BirthPlanCard', () => ({ default: () => null }));
vi.mock('./GuidesSection', () => ({ default: () => null }));
vi.mock('./BabyImage3DOverlay', () => ({ default: () => null }));

import PregnancyTracker from './PregnancyTracker';

const due = addDays(new Date(), 100);

async function openReset(onReset: () => void) {
  render(<PregnancyTracker dueDate={due} onSetDueDate={() => {}} onResetPregnancy={onReset} />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit due date' }));
  fireEvent.click(await screen.findByRole('button', { name: /End \/ Reset Pregnancy Tracking/ }));
  return screen.findByRole('alertdialog');
}

describe('PregnancyTracker: ending pregnancy tracking', () => {
  it('asks first, and keeps everything when she chooses Keep tracking', async () => {
    const onReset = vi.fn();
    await openReset(onReset);
    expect(screen.getByText('End pregnancy tracking?')).toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep tracking' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onReset).not.toHaveBeenCalled();
  });

  it('ends tracking only after End tracking', async () => {
    const onReset = vi.fn();
    await openReset(onReset);
    fireEvent.click(screen.getByRole('button', { name: 'End tracking' }));
    await waitFor(() => expect(onReset).toHaveBeenCalledTimes(1));
  });
});
