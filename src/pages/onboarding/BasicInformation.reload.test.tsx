import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { OnboardingProvider, useOnboarding } from '@/contexts/OnboardingContext';
import BasicInformation from './BasicInformation';

// Onboarding answers are kept in localStorage as JSON, so after a reload
// (or reopening the app half-way through sign-up) every date came back as
// a string, and the basics step crashed on dateOfBirth.getFullYear().

const save = (data: unknown) => localStorage.setItem('womanie-onboarding', JSON.stringify(data));

describe('onboarding after a reload', () => {
  beforeEach(() => localStorage.clear());

  it('the basics step shows the saved date of birth instead of crashing', () => {
    save({
      basicInfo: { dateOfBirth: new Date(1990, 3, 12), height: 168, heightUnit: 'cm', weight: 60, weightUnit: 'kg', bloodType: '' },
      lifeStage: { stage: '' },
      currentStep: 2,
    });
    render(<MemoryRouter><OnboardingProvider><BasicInformation /></OnboardingProvider></MemoryRouter>);
    expect(screen.getByRole('spinbutton', { name: 'Birth day' })).toHaveValue(12);
    expect(screen.getByRole('button', { name: /1990/ })).toBeInTheDocument();
  });

  it('typing day 31 with February chosen keeps February (was 3 March)', () => {
    save({
      basicInfo: { dateOfBirth: new Date(1990, 1, 19), height: 168, heightUnit: 'cm', weight: 60, weightUnit: 'kg', bloodType: '' },
      lifeStage: { stage: '' },
      currentStep: 1,
    });
    render(<MemoryRouter><OnboardingProvider><BasicInformation /></OnboardingProvider></MemoryRouter>);
    const day = screen.getByRole('spinbutton', { name: 'Birth day' });
    fireEvent.change(day, { target: { value: '31' } });
    expect(day).toHaveValue(28);
    expect(screen.getByRole('button', { name: /28.*(02|Feb).*1990/ })).toBeInTheDocument();
  });

  it('a date of birth later this year (typed in the boxes) is refused with a message', () => {
    const later = new Date();
    later.setFullYear(later.getFullYear() + 1);
    save({
      basicInfo: { dateOfBirth: later, height: 168, heightUnit: 'cm', weight: 60, weightUnit: 'kg', bloodType: '' },
      lifeStage: { stage: '' },
      currentStep: 1,
    });
    render(<MemoryRouter><OnboardingProvider><BasicInformation /></OnboardingProvider></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('Your date of birth cannot be in the future.');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it('every saved date is a Date again; a broken save starts fresh', () => {
    save({
      basicInfo: { dateOfBirth: null, height: 0, heightUnit: 'cm', weight: 0, weightUnit: 'kg', bloodType: '' },
      lifeStage: { stage: 'pregnant' },
      pregnancy: { dateType: 'dueDate', dueDate: new Date(2027, 3, 18), lastPeriodDate: 'not a date' },
      postpartum: { birthDate: new Date(2026, 10, 1), mainConcerns: [] },
      currentStep: 3,
    });
    const wrapper = ({ children }: { children: ReactNode }) => <OnboardingProvider>{children}</OnboardingProvider>;
    const { result } = renderHook(() => useOnboarding(), { wrapper });
    expect(result.current.data.pregnancy?.dueDate).toBeInstanceOf(Date);
    expect(result.current.data.pregnancy?.dueDate?.getDate()).toBe(18);
    expect(result.current.data.pregnancy?.lastPeriodDate).toBeUndefined();
    expect(result.current.data.postpartum?.birthDate).toBeInstanceOf(Date);

    localStorage.setItem('womanie-onboarding', '{not json');
    const fresh = renderHook(() => useOnboarding(), { wrapper });
    expect(fresh.result.current.data.lifeStage.stage).toBe('');
  });
});
