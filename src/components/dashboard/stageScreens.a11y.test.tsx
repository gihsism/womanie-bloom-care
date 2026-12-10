import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { format } from 'date-fns';
import IVFCalendar, { type IVFEvent } from './ivf/IVFCalendar';
import { WEEKDAY_DAY_MONTH_FMT } from '@/lib/dateFormat';

// Stage screens with a keyboard and a screen reader (A11Y 2026-12-11).

const today = new Date();
const ymd = format(today, 'yyyy-MM-dd');
const ev = (id: string, title: string, done: boolean): IVFEvent => ({
  id, user_id: 'u1', event_date: ymd, event_time: null, event_type: 'injection', title,
  description: null, is_completed: done, remind_before_minutes: null, created_at: '', updated_at: '',
});

describe('IVF calendar days', () => {
  it('each day says its date, today, its events and whether it is selected (was a bare number and colours)', () => {
    render(<IVFCalendar events={[ev('1', 'Gonal-f', true), ev('2', 'Scan', false)]} onSelectDate={vi.fn()} selectedDate={today} />);
    const day = screen.getByRole('button', { name: `${format(today, WEEKDAY_DAY_MONTH_FMT)}, today, Gonal-f (done), Scan` });
    expect(day).toHaveAttribute('aria-current', 'date');
    expect(day).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('no heading lost inside a button', () => {
  it('no <button> on the stage screens wraps an <h1>-<h6> (e.g. menopause symptom cards)', () => {
    const files = import.meta.glob('/src/components/dashboard/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const offenders: string[] = [];
    for (const [path, src] of Object.entries(files)) {
      if (path.includes('.test.')) continue;
      // From "<button" to its "</button>", never across a self-closing "/>" line end.
      for (const m of src.matchAll(/<button\b(?:(?!<\/button>|\/>\s*$)[\s\S])*?<\/button>/gm)) {
        if (/<h[1-6]\b/.test(m[0])) offenders.push(path);
      }
    }
    expect(offenders).toEqual([]);
    expect(files['/src/components/dashboard/MenopauseDashboard.tsx']).toMatch(/aria-labelledby=\{headingId\}/);
  });
});

describe('no mouse-only cards on the patient and doctor screens', () => {
  it('every <Card onClick> is also a keyboard button (role, tabIndex, Enter/Space)', () => {
    const files = {
      ...import.meta.glob('/src/components/dashboard/**/*.tsx', { query: '?raw', import: 'default', eager: true }),
      ...import.meta.glob(['/src/pages/Welcome.tsx', '/src/pages/NotFound.tsx'], { query: '?raw', import: 'default', eager: true }),
      // Sign-up and onboarding, and the doctor side (third pass).
      ...import.meta.glob(['/src/pages/auth/*.tsx', '/src/pages/onboarding/*.tsx'], { query: '?raw', import: 'default', eager: true }),
      ...import.meta.glob(['/src/components/doctor/**/*.tsx', '/src/pages/doctor/*.tsx'], { query: '?raw', import: 'default', eager: true }),
    } as Record<string, string>;
    expect(Object.keys(files)).toEqual(expect.arrayContaining([
      '/src/pages/Welcome.tsx', '/src/pages/NotFound.tsx',
      '/src/pages/auth/SelectUserType.tsx', '/src/pages/onboarding/LifeStageSelection.tsx',
      '/src/components/doctor/patient/PatientSummary.tsx', '/src/pages/doctor/PatientDetails.tsx',
    ]));
    const offenders: string[] = [];
    for (const [path, src] of Object.entries(files)) {
      if (path.includes('.test.')) continue;
      // The opening tag: "<Card>" alone, or up to the first line that ends with ">" (not "=>").
      // (Without the first branch a bare "<Card>" ran on into the next tag, e.g. a <button onClick> inside it.)
      for (const m of src.matchAll(/<Card\b(?:>|[\s\S]*?[^=]>[ \t]*$)/gm)) {
        const tag = m[0];
        if (!/onClick=/.test(tag)) continue;
        if (!/role="(button|link)"/.test(tag) || !/tabIndex=\{0\}/.test(tag) || !/onKeyDown=/.test(tag)) offenders.push(path);
      }
    }
    expect(offenders).toEqual([]);
  });
});
