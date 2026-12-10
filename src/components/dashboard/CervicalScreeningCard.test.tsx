import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
const pushed = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/account-data', () => ({ pushAccountData: (_u: string, k: string) => { pushed.push(k); }, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));

import CervicalScreeningCard from './CervicalScreeningCard';

const setAge = (years: number) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - years); d.setMonth(0, 1);
  localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ dateOfBirth: d.toISOString().slice(0, 10) }));
};

describe('CervicalScreeningCard', () => {
  beforeEach(() => { localStorage.clear(); pushed.length = 0; });

  it('not shown in pregnancy', () => {
    const { container } = render(<CervicalScreeningCard mode="pregnancy" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('under 21: nothing to do yet', () => {
    setAge(18);
    render(<CervicalScreeningCard mode="menstrual-cycle" />);
    expect(screen.getByText(/starts at 21 in Switzerland/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a test/ })).not.toBeInTheDocument();
  });

  it('adds a normal test: next screening 3 years later, saved to both keys', () => {
    setAge(34);
    render(<CervicalScreeningCard mode="menstrual-cycle" />);
    fireEvent.click(screen.getByRole('button', { name: /Add a test/ }));
    fireEvent.change(screen.getByLabelText('Date of the test'), { target: { value: '2025-03-04' } });
    fireEvent.change(screen.getByLabelText('Test'), { target: { value: 'hpv' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Next screening: 4 Mar 2028.')).toBeInTheDocument();
    expect(screen.getByText('Up to date')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('womanie_cervical_u1')!)).toEqual([{ date: '2025-03-04', test: 'hpv', result: 'normal', followUp: null }]);
    expect(JSON.parse(localStorage.getItem('womanie_screenings_u1')!)).toEqual({ pap: { lastDone: '2025-03-04' } });
    expect(pushed).toEqual(['womanie_cervical_u1', 'womanie_screenings_u1']);
  });

  it('a result that is not normal asks for the follow-up date, calmly', () => {
    setAge(30);
    localStorage.setItem('womanie_cervical_u1', JSON.stringify([{ date: '2026-06-01', test: 'pap', result: 'abnormal' }]));
    render(<CervicalScreeningCard mode="contraception" />);
    expect(screen.getByText(/usually means closer checks, not cancer/)).toBeInTheDocument();
    expect(screen.getByText('Add follow-up date')).toBeInTheDocument();
  });
});
