import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { OnboardingProvider } from '@/contexts/OnboardingContext';
import LifeStageSelection from './LifeStageSelection';
import SelectUserType from '../auth/SelectUserType';

vi.mock('@/hooks/usePublicPageMeta', () => ({ usePublicPageMeta: () => {} }));

// Sign-up cards with a keyboard and a screen reader (A11Y 2026-12-11, third pass).

describe('Select user type', () => {
  it('the Patient and Healthcare Provider cards are links (were mouse-only <Card onClick>)', () => {
    render(<MemoryRouter><SelectUserType /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /^Patient\s+Track your cycle/ })).toHaveAttribute('href', '/auth/signup');
    expect(screen.getByRole('link', { name: /^Healthcare Provider\b/ })).toHaveAttribute('href', '/auth/doctor-signup');
    expect(screen.getByRole('link', { name: 'Patient login' })).toHaveAttribute('href', '/auth/login');
    expect(screen.getByRole('link', { name: 'Doctor login' })).toHaveAttribute('href', '/auth/doctor-login');
    expect(screen.getByRole('heading', { level: 2, name: 'Patient' })).toBeInTheDocument();
  });
});

describe('Life stage selection', () => {
  const renderPage = () => {
    localStorage.removeItem('womanie-onboarding');
    return render(<MemoryRouter><OnboardingProvider><LifeStageSelection /></OnboardingProvider></MemoryRouter>);
  };

  it('is a named radio group; each radio is named by its title and described by its line', () => {
    renderPage();
    expect(screen.getByRole('radiogroup', { name: 'Which stage are you in right now?' })).toBeInTheDocument();
    const radio = screen.getByRole('radio', { name: 'Pregnancy' });
    expect(radio).toHaveAccessibleDescription('Expecting a baby');
  });

  it('the card picks the stage through the radio label', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    const radio = screen.getByRole('radio', { name: 'Pregnancy' });
    const overlay = container.querySelector('label[for="pregnant"]') as HTMLElement;
    await user.click(overlay);
    expect(radio).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });
});
