import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import CalendarGrid from './calendar/CalendarGrid';
import CalendarLegend from './calendar/CalendarLegend';
import { TodayList, PrimaryButton } from './HomeBlocks';
import type { CyclePrediction } from '@/hooks/useCyclePrediction';
import { OnboardingProvider } from '@/contexts/OnboardingContext';
import PostpartumForm from '@/components/onboarding/PostpartumForm';
import BasicInformation from '@/pages/onboarding/BasicInformation';

vi.mock('@/components/dashboard/DailyLogging', () => ({ default: () => <p>daily log</p> }));
vi.mock('@/components/dashboard/MedicineLog', () => ({ default: () => <p>medicines</p> }));
import LogSheet from './LogSheet';

// Accessibility pass on the everyday screens (A11Y 2026-12-22): calendar,
// Home, the Log sheet, onboarding. Medical wording unchanged.

const prediction = {
  averageCycleLength: 28, averagePeriodLength: 5, confidenceWindow: 0, learnedCycles: [],
  predictedPeriodStart: new Date(2026, 11, 28), predictedOvulationDate: new Date(2026, 11, 14),
} as unknown as CyclePrediction;

const renderGrid = (onSelectDate = vi.fn(), extra: Partial<React.ComponentProps<typeof CalendarGrid>> = {}) => render(
  <CalendarGrid
    currentMonth={new Date(2026, 1, 1)}
    selectedDate={new Date(2026, 1, 10)}
    onSelectDate={onSelectDate}
    lastPeriodStart={new Date(2026, 0, 20)}
    cycleLength={28}
    periodLength={5}
    selectedMode="menstrual-cycle"
    daySignals={{}}
    prediction={prediction}
    {...extra}
  />,
);

describe('Cycle calendar with a keyboard and a screen reader', () => {
  it('is a grid named by its month, with weekday column headers said in full', () => {
    renderGrid();
    const grid = screen.getByRole('grid', { name: 'February 2026' });
    const headers = within(grid).getAllByRole('columnheader');
    expect(headers.map(h => h.textContent)).toEqual(['SSunday', 'MMonday', 'TTuesday', 'WWednesday', 'TThursday', 'FFriday', 'SSaturday']);
    expect(within(grid).getAllByRole('row').length).toBeGreaterThan(4);
    expect(within(grid).getAllByRole('gridcell').length % 7).toBe(0);
  });

  it('one Tab stop (the selected day); arrows move a day or a week, Home / End the week', async () => {
    const user = userEvent.setup();
    renderGrid();
    const grid = screen.getByRole('grid');
    const tabbable = within(grid).getAllByRole('button').filter(b => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toHaveAccessibleName(/^Tue 10 Feb/);
    tabbable[0].focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveAccessibleName(/^Wed 11 Feb/);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveAccessibleName(/^Wed 18 Feb/);
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(document.activeElement).toHaveAccessibleName(/^Tue 10 Feb/);
    await user.keyboard('{Home}');
    expect(document.activeElement).toHaveAccessibleName(/^Sun 8 Feb/);
    await user.keyboard('{End}');
    expect(document.activeElement).toHaveAccessibleName(/^Sat 14 Feb/);
    expect(within(grid).getAllByRole('button').filter(b => b.tabIndex === 0)).toHaveLength(1);
  });

  it('Enter on the focused day opens it, as a tap does', async () => {
    const user = userEvent.setup();
    const onSelectDate = vi.fn();
    renderGrid(onSelectDate);
    screen.getByRole('button', { name: /^Tue 10 Feb/ }).focus();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(onSelectDate).toHaveBeenCalledTimes(1);
    expect(onSelectDate.mock.calls[0][0].getDate()).toBe(11);
  });

  it('the selected day is marked on its grid cell (aria-selected), not as a pressed button', () => {
    renderGrid();
    const day = screen.getByRole('button', { name: /^Tue 10 Feb/ });
    expect(day).not.toHaveAttribute('aria-pressed');
    expect(day.closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /^Wed 11 Feb/ }).closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'false');
  });

  it('PageUp / PageDown ask for the previous / next month', async () => {
    const user = userEvent.setup();
    const onShiftMonth = vi.fn();
    renderGrid(vi.fn(), { onShiftMonth });
    screen.getByRole('button', { name: /^Tue 10 Feb/ }).focus();
    await user.keyboard('{PageDown}');
    expect(onShiftMonth).toHaveBeenLastCalledWith(1);
    await user.keyboard('{PageUp}');
    expect(onShiftMonth).toHaveBeenLastCalledWith(-1);
  });

  it('a logged day names what was logged (the dots differ only by colour)', () => {
    renderGrid(vi.fn(), { daySignals: { '2026-02-12': { symptoms: ['cramps'], intercourse: [], mood: ['happy'], discharge: '' } } });
    expect(screen.getByRole('button', { name: 'Thu 12 Feb, log saved: symptoms, mood' })).toBeInTheDocument();
  });

  it('the key shows the day icons, not only colours', () => {
    const { container } = render(<CalendarLegend selectedMode="menstrual-cycle" />);
    for (const label of ['Period', 'Fertile', 'Ovulation', 'PMS']) {
      const swatch = screen.getByText(label).previousElementSibling as HTMLElement;
      expect(swatch.querySelector('svg'), label).not.toBeNull();
      expect(swatch).toHaveAttribute('aria-hidden', 'true');
    }
    expect(container.querySelectorAll('[class*="border-dashed"]').length).toBe(2); // Predicted, Window
  });
});

describe('Home: links go somewhere, buttons do something', () => {
  it('a Today row to a screen is a link; a row that opens the Log sheet is a button', () => {
    const go = vi.fn();
    render(<MemoryRouter><TodayList go={go} items={[
      { id: 'a', label: 'Visit today at 14:30', target: '/dashboard/appointments' },
      { id: 'b', label: 'Log today', target: 'sheet:log' },
    ]} /></MemoryRouter>);
    const link = screen.getByRole('link', { name: 'Visit today at 14:30' });
    expect(link).toHaveAttribute('href', '/dashboard/appointments');
    fireEvent.click(link);
    expect(go).toHaveBeenCalledWith('/dashboard/appointments');
    fireEvent.click(screen.getByRole('button', { name: 'Log today' }));
    expect(go).toHaveBeenCalledWith('sheet:log');
  });

  it('the filled button is a link when it goes to a screen', () => {
    render(<MemoryRouter><PrimaryButton go={vi.fn()} action={{ label: 'Count kicks', target: '/dashboard/stage#kick-counter' }} secondary={{ label: 'Log today', target: 'sheet:log' }} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Count kicks' })).toHaveAttribute('href', '/dashboard/stage#kick-counter');
    expect(screen.getByRole('button', { name: 'Log today' })).toHaveClass('tap-target');
  });

  it('the Log sheet shortcuts are links with 44 px touch areas', () => {
    render(<MemoryRouter><LogSheet open="log" onOpenChange={vi.fn()} mode="postpartum" weeksPregnant={null} /></MemoryRouter>);
    const dialog = screen.getByRole('dialog', { name: 'Log today' });
    const feed = within(dialog).getByRole('link', { name: 'Feed' });
    expect(feed).toHaveAttribute('href', '/dashboard/baby?tab=feed');
    expect(feed).toHaveClass('tap-target');
  });
});

describe('Onboarding forms', () => {
  const withProviders = (ui: React.ReactNode) => {
    localStorage.removeItem('womanie-onboarding');
    return render(<MemoryRouter><OnboardingProvider>{ui}</OnboardingProvider></MemoryRouter>);
  };

  it('the date button is named by its question, and the star is heard as "required"', () => {
    withProviders(<PostpartumForm />);
    expect(screen.getByRole('button', { name: 'When was your baby born? (required) Pick a date' })).toBeInTheDocument();
    expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');
  });

  it('basic info: date of birth is a named group, height and weight are required fields', () => {
    withProviders(<BasicInformation />);
    expect(screen.getByRole('group', { name: 'Date of Birth (required)' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Birth day' })).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('spinbutton', { name: /^Height/ })).toBeRequired();
    expect(screen.getByRole('spinbutton', { name: /^Weight/ })).toBeRequired();
    const skip = screen.getByRole('button', { name: 'Skip for now' });
    expect(skip).toHaveAttribute('type', 'button');
    expect(skip).toHaveClass('tap-target');
  });
});

describe('Ask AI copy button on touch screens', () => {
  it('always shows on a device without hover, with a 44 px touch area; hover-only on desktop', () => {
    const src = readFileSync(resolve(__dirname, '../../pages/AIDoctorChat.tsx'), 'utf8');
    const cls = src.match(/className="([^"]*)"\s*aria-label="Copy this reply"/)?.[1] ?? '';
    expect(cls).toContain('opacity-0 group-hover:opacity-100');
    expect(cls).toContain('[@media(hover:none)]:opacity-100');
    expect(cls).toContain('[@media(hover:none)]:before:-inset-y-[13px]');
  });
});

describe('dialogs fit a zoomed screen', () => {
  it('a centred dialog scrolls inside the window instead of being cut off at 200% text', () => {
    const src = readFileSync(resolve(__dirname, '../ui/dialog.tsx'), 'utf8');
    expect(src).toMatch(/max-h-\[calc\(100dvh-2rem\)\] overflow-y-auto/);
    const sheet = readFileSync(resolve(__dirname, './calendar/DailyLogSheet.tsx'), 'utf8');
    expect(sheet).toContain('flex-1 min-h-0');
    expect(sheet).not.toContain('h-[calc(80vh-120px)]');
  });
});
