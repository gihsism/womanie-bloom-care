import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import NewDocInsights from './NewDocInsights';

const doc = (id: string, uploaded_at: string) => ({ id, uploaded_at, ai_summary: 'done', ai_suggested_name: id, file_name: `${id}.pdf` });
const lab = (id: string, document_id: string, title: string, value: string, status: string, date: string) =>
  ({ id, document_id, title, value, unit: 'µg/L', status, data_type: 'lab_result', date_recorded: date });

const show = (documents: ReturnType<typeof doc>[], medicalData: ReturnType<typeof lab>[]) =>
  render(<MemoryRouter><NewDocInsights documents={documents} medicalData={medicalData} /></MemoryRouter>);

describe('NewDocInsights ("what changed" banner after an upload)', () => {
  it('an old report uploaded late is compared with the readings before it, not newer ones', () => {
    // Uploaded today: a 2025 report with a low ferritin. Her 2026 report
    // (normal) is newer, so the 2025 value did not "worsen" from it.
    const { container } = show(
      [doc('old-report', '2026-11-28T10:00:00Z'), doc('recent', '2026-06-01T10:00:00Z')],
      [
        lab('a', 'old-report', 'Ferritin', '9', 'abnormal', '2025-03-01'),
        lab('b', 'recent', 'Ferritin', '40', 'normal', '2026-05-20'),
      ],
    );
    expect(screen.queryByText(/worsened/i)).toBeNull();
    expect(container.textContent).not.toMatch(/from 40/);
  });

  it('matches one test spelled two ways', () => {
    show(
      [doc('new', '2026-11-28T10:00:00Z'), doc('prev', '2026-06-01T10:00:00Z')],
      [
        lab('a', 'new', 'Ferritin', '9', 'abnormal', '2026-11-20'),
        lab('b', 'prev', 'ferritin ', '40', 'normal', '2026-05-20'),
      ],
    );
    expect(screen.getByText(/1 worsened/)).toBeInTheDocument();
  });

  it('the same report uploaded again is not "new" or "worsened" against itself', () => {
    const { container } = show(
      [doc('again', '2026-11-28T10:00:00Z'), doc('first', '2026-11-27T10:00:00Z'), doc('older', '2026-01-01T10:00:00Z')],
      [
        lab('a', 'again', 'Ferritin', '9', 'abnormal', '2026-11-20'),
        lab('b', 'first', 'Ferritin', '9', 'abnormal', '2026-11-20'),
        lab('c', 'older', 'Ferritin', '40', 'normal', '2025-12-20'),
      ],
    );
    // Compared with the earlier report (40, normal), not with its own copy.
    expect(container.textContent).toMatch(/1 worsened/);
  });

  it('her first report: no banner at all (nothing earlier to compare; the doctor list already shows it)', () => {
    const { container } = show([doc('first', '2026-12-10T08:00:00Z')], [lab('a', 'first', 'Ferritin', '9', 'abnormal', '2026-12-02')]);
    expect(container.textContent).toBe('');
  });

  it('a later report with only tests she never had before: no banner either', () => {
    const { container } = show(
      [doc('new', '2026-11-28T10:00:00Z'), doc('prev', '2026-06-01T10:00:00Z')],
      [lab('a', 'new', 'Ferritin', '9', 'abnormal', '2026-11-20'), lab('b', 'prev', 'TSH', '2.1', 'normal', '2026-05-20')],
    );
    expect(container.textContent).toBe('');
  });

  it('a new concern still shows next to a real change', () => {
    show(
      [doc('new', '2026-11-28T10:00:00Z'), doc('prev', '2026-06-01T10:00:00Z')],
      [
        lab('a', 'new', 'Ferritin', '9', 'abnormal', '2026-11-20'), lab('b', 'prev', 'Ferritin', '40', 'normal', '2026-05-20'),
        lab('c', 'new', 'Vitamin D', '12', 'abnormal', '2026-11-20'),
      ],
    );
    expect(screen.getByText(/1 worsened · 1 new concern/)).toBeInTheDocument();
  });

  it('keeps the "since your last test" heading when an earlier reading exists', () => {
    show(
      [doc('new', '2026-11-28T10:00:00Z'), doc('prev', '2026-06-01T10:00:00Z')],
      [lab('a', 'new', 'Ferritin', '9', 'abnormal', '2026-11-20'), lab('b', 'prev', 'Ferritin', '40', 'normal', '2026-05-20')],
    );
    expect(screen.getByText("What's changed since your last test")).toBeInTheDocument();
  });
});
