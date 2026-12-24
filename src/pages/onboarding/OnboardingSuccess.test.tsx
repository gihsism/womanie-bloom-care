import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// QA 2026-12-24 (code review of a new user's onboarding): the last step said
// "You're set up" even when her stage and last period could not be saved
// (offline, server error), and "Go to Home" then wiped her answers.

const h = vi.hoisted(() => ({
  results: [] as boolean[],
  auth: { user: { id: 'u1' } as { id: string } | null, loading: false },
  reset: vi.fn(),
}));
vi.mock('@/lib/onboarding-commit', () => ({ commitOnboarding: vi.fn(async () => h.results.shift() ?? true) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/contexts/OnboardingContext', () => ({ useOnboarding: () => ({ data: { lifeStage: { stage: 'regular-cycle' } }, resetOnboarding: h.reset }) }));

import OnboardingSuccess from './OnboardingSuccess';

beforeEach(() => { h.results = []; h.reset.mockClear(); h.auth = { user: { id: 'u1' }, loading: false }; });

describe('Onboarding: last step', () => {
  it('a failed save says so and offers Try again; once saved it is "You\'re set up"', async () => {
    h.results = [false, true];
    render(<MemoryRouter><OnboardingSuccess /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't save your answers just now");
    expect(screen.getByRole('heading')).toHaveTextContent("Your answers aren't saved yet");
    expect(screen.queryByRole('button', { name: /Go to Home/ })).toBeNull();
    // No way off this page while unsaved: Try again stays reachable, her answers stay.
    expect(screen.queryByRole('button', { name: 'Show me around first' })).toBeNull();
    expect(h.reset).not.toHaveBeenCalled();
    expect(document.title).toMatch(/^Answers not saved yet/);
    expect(document.title).not.toMatch(/set up/);
  });

  it('Try again saves again', async () => {
    h.results = [false, true];
    render(<MemoryRouter><OnboardingSuccess /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Go to Home/ })).toBeInTheDocument();
    expect(screen.getByRole('heading')).toHaveTextContent("You're set up");
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.title).toMatch(/^You're set up/);
    expect(screen.getByRole('button', { name: 'Show me around first' })).toBeInTheDocument();
  });

  it('signed out: nothing can be saved, so it asks her to sign in instead of "You\'re set up"', () => {
    h.auth = { user: null, loading: false };
    render(<MemoryRouter><OnboardingSuccess /></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('You are signed out');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show me around first' })).toBeNull();
    expect(document.title).toMatch(/^Answers not saved yet/);
  });
});
