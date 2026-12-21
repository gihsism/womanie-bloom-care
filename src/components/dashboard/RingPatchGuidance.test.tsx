import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RingPatchGuidance from './RingPatchGuidance';

describe('RingPatchGuidance sheet (IENK 8.2026)', () => {
  it('ring out under 48 h: put it back, protected; IENK and the leaflet line shown', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" week={2} />);
    fireEvent.click(screen.getByRole('button', { name: 'Less than 48 h' }));
    expect(screen.getByText('Ring out for less than 48 hours')).toBeInTheDocument();
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
    expect(screen.getByTestId('ring-patch-source').textContent).toMatch(/IENK, August 2026.*Your product leaflet may be stricter; if in doubt ask a pharmacist\./);
  });
  it('ring out 48 h or more: the week is pre-filled from her cycle day; week 1 flags EC, week 2 does not', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" week={1} />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    expect(screen.getByRole('button', { name: 'Week 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Week 2' }));
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
    expect(screen.getByText(/Extra protection:/).parentElement?.textContent).toMatch(/7 days/);
  });
  it('patch: no "same ring" option; patch-free week 1 day too long is high risk', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="patch" week={null} />);
    expect(screen.queryByRole('button', { name: 'Same ring in too long' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Patch-free week too long' }));
    fireEvent.click(screen.getByRole('button', { name: '1 day or more (8 days off or more)' }));
    expect(screen.getByText('Patch-free week a day or more too long')).toBeInTheDocument();
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
  });
  it('ring in more than 5 weeks: high risk', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" week={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Same ring in too long' }));
    fireEvent.click(screen.getByRole('button', { name: 'More than 5 weeks' }));
    expect(screen.getByText('Ring in for more than 5 weeks')).toBeInTheDocument();
  });
});
