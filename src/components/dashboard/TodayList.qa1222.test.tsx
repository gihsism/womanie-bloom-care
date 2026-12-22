import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodayList } from './HomeBlocks';
import { NOTHING_TODAY, TODAY_CHECKING, TODAY_LOAD_FAILED, TODAY_PARTLY_LOADED } from '@/lib/todayItems';

// QA 2026-12-22: before Home's reads answer, or when one failed, the Today
// list never says "Nothing needs you today".
const go = () => {};
const row = { id: 'visit-today', label: 'Visit today at 14:30', target: '/dashboard/appointments' };

describe('TodayList empty and error states', () => {
  it('loading: "Checking ..." instead of "Nothing needs you today"', () => {
    render(<MemoryRouter><TodayList items={[]} go={go} loadState="loading" /></MemoryRouter>);
    expect(screen.getByText(TODAY_CHECKING)).toBeTruthy();
    expect(screen.queryByText(NOTHING_TODAY)).toBeNull();
  });
  it('failed and empty: says it could not check', () => {
    render(<MemoryRouter><TodayList items={[]} go={go} loadState="failed" /></MemoryRouter>);
    expect(screen.getByText(TODAY_LOAD_FAILED)).toBeTruthy();
    expect(screen.queryByText(NOTHING_TODAY)).toBeNull();
  });
  it('failed with rows: the rows plus a quiet note', () => {
    render(<MemoryRouter><TodayList items={[row]} go={go} loadState="failed" /></MemoryRouter>);
    expect(screen.getByText(row.label)).toBeTruthy();
    expect(screen.getByText(TODAY_PARTLY_LOADED)).toBeTruthy();
  });
  it('ready and empty: "Nothing needs you today"', () => {
    render(<MemoryRouter><TodayList items={[]} go={go} loadState="ready" /></MemoryRouter>);
    expect(screen.getByText(NOTHING_TODAY)).toBeTruthy();
  });
  it('a long urgent row wraps instead of being cut before "call 144 now"', () => {
    const label = 'You logged an emergency sign: if it is still happening, call 144 now';
    render(<MemoryRouter><TodayList items={[{ id: 'ivf-warning', label, target: '/dashboard/stage#ivf-tww' }]} go={go} loadState="ready" /></MemoryRouter>);
    const el = screen.getByText(label);
    expect(el.className).not.toMatch(/\btruncate\b|line-clamp-1|whitespace-nowrap/);
    expect(el.className).toMatch(/break-words/);
  });
});
