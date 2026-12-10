import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// The date box used to save on every change (each step of picking a date
// logged a screening). Now only the button saves, with the chosen date.

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
const toasts = vi.hoisted(() => [] as string[]);
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: (t: { title: string }) => { toasts.push(t.title); } }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

import ScreeningTracker from './ScreeningTracker';

const stored = () => JSON.parse(localStorage.getItem('womanie_screenings_u1') ?? '{}');
const MAMMO = 'Mammogram';

function row(label: RegExp) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

beforeEach(() => { localStorage.clear(); toasts.length = 0; });

describe('ScreeningTracker', () => {
  it('changing the date saves nothing; the button saves the chosen date', () => {
    render(<ScreeningTracker scope="post-menopause" />);
    const date = row(new RegExp(`Date done, ${MAMMO}`, 'i'));
    fireEvent.change(date, { target: { value: '2025-02-03' } });
    expect(stored()).toEqual({});
    expect(toasts).toEqual([]);
    const li = date.closest('li')!;
    const save = Array.from(li.querySelectorAll('button')).find(b => b.textContent?.includes('Save date'))!;
    fireEvent.click(save);
    expect(stored().mammogram).toEqual({ lastDone: '2025-02-03' });
    expect(toasts).toHaveLength(1);
  });

  it('Undo puts back the date she had before', () => {
    localStorage.setItem('womanie_screenings_u1', JSON.stringify({ mammogram: { lastDone: '2024-01-10' } }));
    render(<ScreeningTracker scope="post-menopause" />);
    const date = row(new RegExp(`Date done, ${MAMMO}`, 'i'));
    fireEvent.change(date, { target: { value: '2025-02-03' } });
    fireEvent.click(Array.from(date.closest('li')!.querySelectorAll('button')).find(b => b.textContent?.includes('Save date'))!);
    expect(stored().mammogram.lastDone).toBe('2025-02-03');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Undo, ${MAMMO}`, 'i') }));
    expect(stored().mammogram.lastDone).toBe('2024-01-10');
  });

  it('a saved date can be removed', () => {
    localStorage.setItem('womanie_screenings_u1', JSON.stringify({ mammogram: { lastDone: '2024-01-10' }, dexa: { lastDone: '2024-05-01' } }));
    render(<ScreeningTracker scope="post-menopause" />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Remove the date for ${MAMMO}`, 'i') }));
    expect(stored().mammogram).toBeUndefined();
    expect(stored().dexa).toEqual({ lastDone: '2024-05-01' });
  });

  it('the Pap row says when its date came from the cervical screening card', () => {
    const NOTE = 'Updated from your cervical screening card';
    localStorage.setItem('womanie_cervical_u1', JSON.stringify([{ date: '2025-03-04', test: 'pap', result: 'normal' }]));
    localStorage.setItem('womanie_screenings_u1', JSON.stringify({ pap: { lastDone: '2025-03-04' }, mammogram: { lastDone: '2025-03-04' } }));
    const { unmount } = render(<ScreeningTracker scope="post-menopause" />);
    const note = screen.getByText(NOTE);
    // Under the Pap row only.
    expect(note.closest('li')?.textContent).toContain('Pap smear');
    expect(screen.getAllByText(NOTE)).toHaveLength(1);
    // A date she then logs on the row herself: no note.
    const date = row(/Date done, Pap smear/i);
    fireEvent.change(date, { target: { value: '2025-06-01' } });
    fireEvent.click(Array.from(date.closest('li')!.querySelectorAll('button')).find(b => b.textContent?.includes('Save date'))!);
    expect(screen.queryByText(NOTE)).toBeNull();
    unmount();
    // A Pap date the card never had: no note.
    localStorage.setItem('womanie_screenings_u1', JSON.stringify({ pap: { lastDone: '2024-01-01' } }));
    render(<ScreeningTracker scope="post-menopause" />);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('no Undo or Remove before anything is logged', () => {
    render(<ScreeningTracker scope="post-menopause" />);
    expect(screen.queryByRole('button', { name: /Undo|Remove the date/ })).toBeNull();
  });
});
