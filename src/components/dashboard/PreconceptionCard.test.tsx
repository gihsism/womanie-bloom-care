import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = vi.hoisted(() => ({ user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import PreconceptionCard from './PreconceptionCard';
import { PREP_ITEMS, parseTicks, progress } from '@/lib/preconception';

const ui = (mode = 'conception') => <MemoryRouter><PreconceptionCard mode={mode} /></MemoryRouter>;

describe('PreconceptionCard', () => {
  beforeEach(() => localStorage.clear());

  it('only on the trying-to-conceive stage', () => {
    const { container } = render(ui('menstrual-cycle'));
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the checklist with the BLV folic acid advice and saves ticks', () => {
    render(ui());
    expect(screen.getByText(`0 of ${PREP_ITEMS.length} done`)).toBeInTheDocument();
    expect(screen.getByText(/400 µg a day, ideally from at least 4 weeks before/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Start folic acid' }));
    expect(screen.getByText(`1 of ${PREP_ITEMS.length} done`)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('womanie_preconception_u1')!)).toEqual({ folic: true });
  });

  it('folds once everything is done, and opens again on tap', () => {
    localStorage.setItem('womanie_preconception_u1', JSON.stringify(Object.fromEntries(PREP_ITEMS.map(i => [i.id, true]))));
    render(ui());
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Getting ready for pregnancy/ }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(PREP_ITEMS.length);
  });

  it('parseTicks drops junk and unknown ids', () => {
    expect(parseTicks({ folic: true, nope: true, iron: 'yes' })).toEqual({ folic: true });
    expect(progress({ folic: true }).done).toBe(1);
  });
});
