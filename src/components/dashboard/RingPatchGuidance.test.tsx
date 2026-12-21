import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RingPatchGuidance from './RingPatchGuidance';

// Today 2026-12-21 is cycle day 8 when the cycle started 2026-12-14.
const TODAY = '2026-12-21';
const DAY8 = { cycleStart: '2026-12-14', schedule: 'usual' as const };

describe('RingPatchGuidance sheet (IENK 8.2026)', () => {
  it('ring out under 48 h: put it back, protected; IENK and the leaflet line shown', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Less than 48 h' }));
    expect(screen.getByText('Ring out for less than 48 hours')).toBeInTheDocument();
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
    expect(screen.getByTestId('ring-patch-source').textContent).toMatch(/IENK, August 2026.*for a ring out or a patch off, the same 48-hour limit.*Your product leaflet may be stricter; if in doubt ask a pharmacist\./);
  });
  it('blocker 1: today is day 8, ring out 48 h or more, no explicit pick -> NOT low risk (week stays "Not sure")', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={DAY8} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Week 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
    expect(screen.getByTestId('ring-patch-today').textContent).toBe('Today is day 8 of your cycle.');
    expect(screen.getByText('In which week did the ring come out?')).toBeInTheDocument();
  });
  it('blocker 1: the week comes from the date it happened (day 5 = week 1 = high risk), not from today (day 8)', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={DAY8} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    fireEvent.change(screen.getByLabelText('On which day did the ring come out?'), { target: { value: '2026-12-18' } });
    expect(screen.getByRole('button', { name: 'Week 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('On which day did the ring come out?'), { target: { value: '2026-12-21' } });
    expect(screen.getByRole('button', { name: 'Week 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
  });
  it('without saved dates: no date field, week "Not sure"; an explicit Week 2 pick gives low risk with 7 days of condoms', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    expect(screen.queryByLabelText('On which day did the ring come out?')).toBeNull();
    expect(screen.queryByTestId('ring-patch-today')).toBeNull();
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Week 2' }));
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
    expect(screen.getByText(/Extra protection:/).parentElement?.textContent).toMatch(/7 days/);
  });
  it('blocker 2: first patch after the patch-free week, 1 day or more late -> high risk; "No" + under 48 h -> low risk', () => {
    const { unmount } = render(<RingPatchGuidance open onOpenChange={vi.fn()} method="patch" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    fireEvent.click(screen.getByRole('button', { name: '1 day or more (8 days off or more)' }));
    expect(screen.getByText('Patch-free week a day or more too long')).toBeInTheDocument();
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
    unmount();
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="patch" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'Less than 48 h' }));
    expect(screen.getByText('About emergency contraception')).toBeInTheDocument();
  });
  it('blocker 2: first-patch question not answered + under 48 h -> the 24-hour warning, EC flagged', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="patch" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Less than 48 h' }));
    expect(screen.getByText(/If this was the first patch after your patch-free week: 24 hours late or more/)).toBeInTheDocument();
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
  });
  it('patch: no "same ring" option; ring in more than 5 weeks is high risk; ring buttons say "more than 3, up to 4"', () => {
    const { unmount } = render(<RingPatchGuidance open onOpenChange={vi.fn()} method="patch" dates={{}} today={TODAY} />);
    expect(screen.queryByRole('button', { name: 'Same ring in too long' })).toBeNull();
    unmount();
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={{}} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: 'Same ring in too long' }));
    expect(screen.getByRole('button', { name: 'More than 3, up to 4 weeks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More than 4, up to 5 weeks' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More than 5 weeks' }));
    expect(screen.getByText('Ring in for more than 5 weeks')).toBeInTheDocument();
  });
  it('second review blocker: an old saved start (2026-09-21) + event 2026-12-21 stays "Not sure", with the update-your-dates line; no "Today is day" hint', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={{ cycleStart: '2026-09-21', schedule: 'usual' }} today={TODAY} />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    expect(screen.queryByTestId('ring-patch-today')).toBeNull();
    fireEvent.change(screen.getByLabelText('On which day did the ring come out?'), { target: { value: '2026-12-21' } });
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Week 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('ring-patch-stale-start').textContent).toBe('Your saved cycle start is more than 4 weeks before that day; pick the week yourself or update your dates.');
    expect(screen.getByText('Emergency contraception may be needed')).toBeInTheDocument();
  });
  it('a date in the free week (day 22-28) or before the start stays "Not sure", after a week was set', () => {
    render(<RingPatchGuidance open onOpenChange={vi.fn()} method="ring" dates={DAY8} today="2027-01-10" />);
    fireEvent.click(screen.getByRole('button', { name: '48 h or more' }));
    const field = () => screen.getByLabelText('On which day did the ring come out?');
    fireEvent.change(field(), { target: { value: '2026-12-18' } });
    expect(screen.getByRole('button', { name: 'Week 1' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(field(), { target: { value: '2027-01-04' } }); // day 22
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('ring-patch-stale-start')).toBeNull();
    fireEvent.change(field(), { target: { value: '2026-12-18' } });
    fireEvent.change(field(), { target: { value: '2026-12-10' } }); // before the start
    expect(screen.getByRole('button', { name: 'Not sure' })).toHaveAttribute('aria-pressed', 'true');
  });
});
