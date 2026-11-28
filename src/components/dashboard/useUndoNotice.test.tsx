import { describe, it, expect } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useUndoNotice } from './useUndoNotice';

let showFn: ReturnType<typeof useUndoNotice>[1];
function Host() {
  const [node, show] = useUndoNotice();
  showFn = show;
  return <div>{node}</div>;
}

describe('useUndoNotice', () => {
  it('Undo that worked says "Removed."', async () => {
    render(<Host />);
    act(() => showFn('Feed saved ✓', async () => true));
    await userEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(await screen.findByText('Removed.')).toBeTruthy();
  });

  it('Undo that could not delete (offline) does not claim "Removed."', async () => {
    render(<Host />);
    act(() => showFn('Feed saved ✓', async () => false));
    await userEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(await screen.findByText('Could not undo. Check your connection and try again.')).toBeTruthy();
    expect(screen.queryByText('Removed.')).toBeNull();
  });

  it('Undo that throws shows the same message (no unhandled rejection)', async () => {
    render(<Host />);
    act(() => showFn('Feed saved ✓', async () => { throw new Error('network'); }));
    await userEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(await screen.findByText('Could not undo. Check your connection and try again.')).toBeTruthy();
  });
});
