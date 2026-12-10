import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CancelVisitDialog from './CancelVisitDialog';

const target = { doctorLabel: 'Dr. Muster', when: 'Thu 3 Dec, 09:00' };

describe('CancelVisitDialog (patient)', () => {
  it('names the visit, says Undo is possible, and cancels without a reason', () => {
    const onConfirm = vi.fn();
    render(<CancelVisitDialog target={target} busy={false} onKeep={vi.fn()} onConfirm={onConfirm} />);
    expect(screen.getByText('Cancel this visit?')).toBeInTheDocument();
    expect(screen.getByText(/Dr\. Muster · Thu 3 Dec, 09:00/)).toBeInTheDocument();
    expect(screen.getByText(/tap Undo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel visit' }));
    expect(onConfirm).toHaveBeenCalledWith('');
  });

  it('passes the optional reason, trimmed', () => {
    const onConfirm = vi.fn();
    render(<CancelVisitDialog target={target} busy={false} onKeep={vi.fn()} onConfirm={onConfirm} />);
    const box = screen.getByLabelText(/Reason/);
    expect(box).toHaveAttribute('maxLength', '300');
    fireEvent.change(box, { target: { value: '  I have a fever  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel visit' }));
    expect(onConfirm).toHaveBeenCalledWith('I have a fever');
  });

  it('"Keep visit" changes nothing', () => {
    const onKeep = vi.fn();
    const onConfirm = vi.fn();
    render(<CancelVisitDialog target={target} busy={false} onKeep={onKeep} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Keep visit' }));
    expect(onKeep).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows the box empty again when opened for another visit', () => {
    const { rerender } = render(<CancelVisitDialog target={target} busy={false} onKeep={vi.fn()} onConfirm={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Away' } });
    rerender(<CancelVisitDialog target={null} busy={false} onKeep={vi.fn()} onConfirm={vi.fn()} />);
    rerender(<CancelVisitDialog target={{ ...target, when: 'Fri 4 Dec, 10:00' }} busy={false} onKeep={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByLabelText(/Reason/)).toHaveValue('');
  });

  it('keeps the text she typed while the page re-renders with the same visit', () => {
    const { rerender } = render(<CancelVisitDialog target={target} busy={false} onKeep={vi.fn()} onConfirm={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Away' } });
    rerender(<CancelVisitDialog target={{ ...target }} busy={false} onKeep={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByLabelText(/Reason/)).toHaveValue('Away');
  });
});
