import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import DailyLogSheet from './DailyLogSheet';

// Calendar > a day > the log sheet, with a screen reader: each choice says
// whether it is selected (it was shown only by its border colour), and the
// section headings sit one level under the sheet's title.
const signal = {
  date: '2026-12-11',
  symptoms: ['cramps'],
  intercourse: [],
  mood: [],
  discharge: 'ewcm',
  notes: '',
};

describe('DailyLogSheet accessibility', () => {
  it('announces which symptoms, moods and discharge are selected', () => {
    render(
      <DailyLogSheet open onOpenChange={vi.fn()} date={new Date(2026, 11, 11)} signal={signal} onUpdateSignal={vi.fn()} />,
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Cramps' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Headache' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(dialog).getByRole('button', { name: 'Happy' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(dialog).getByRole('button', { name: /Egg White/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('uses level-3 section headings under the level-2 sheet title', () => {
    render(
      <DailyLogSheet open onOpenChange={vi.fn()} date={new Date(2026, 11, 11)} signal={signal} onUpdateSignal={vi.fn()} />,
    );
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
    for (const name of ['Symptoms', 'Mood', 'Intimacy', 'Cervical Mucus']) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
    expect(screen.queryAllByRole('heading', { level: 4 })).toHaveLength(0);
  });
});
