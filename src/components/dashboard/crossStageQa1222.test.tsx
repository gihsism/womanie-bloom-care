// Cross-stage QA 2026-12-22 (docs/qa-2026-12-22-cross-stage.md): tap-to-call
// numbers and the shared lines, rendered. Each block failed on main.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ toast: vi.fn(), user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import { SelfHarmSteps, With144 } from '@/components/HelpNumbers';
import { FIRST_PERIODS_144_REMINDER } from '@/lib/firstPeriods';
import { PREGNANCY_144_LINE } from '@/lib/helpNumbers';
import PregnancyWarningSignsCard from './PregnancyWarningSignsCard';
import PostpartumRecoveryCheckin from './PostpartumRecoveryCheckin';
import EpdsScreener from './EpdsScreener';

const STEPS = 'Call Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm), and call your doctor or midwife today. If you cannot reach them today, go to a hospital emergency department. If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.';
const tel = (el: HTMLElement, n: string) => el.querySelector(`a[href="tel:${n}"]`);

beforeEach(() => { localStorage.clear(); h.toast.mockReset(); });

describe('(2) tap-to-call', () => {
  it('With144 links the number to call, not "144 sign" (first-periods help box)', () => {
    const { container } = render(<p><With144 text={FIRST_PERIODS_144_REMINDER} /></p>);
    expect(container.textContent).toBe('If any 144 sign is there, call 144.');
    const a = tel(container, '144')!;
    expect(a).not.toBeNull();
    expect(a.previousSibling?.textContent).toBe('If any 144 sign is there, call ');
  });
  it('the shared self-harm steps: 143, its English line and 144 are links', () => {
    const { container } = render(<p><SelfHarmSteps who="your doctor" /></p>);
    expect(container.textContent).toBe('Call Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm), and call your doctor today. If you cannot reach them today, go to a hospital emergency department. If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.');
    for (const n of ['143', '+41800143000', '144']) expect(tel(container, n), n).not.toBeNull();
  });
  it('pregnancy card: the 144 line comes first and is tappable (was plain "In an emergency, call 144.")', () => {
    render(<PregnancyWarningSignsCard week={30} />);
    const card = screen.getByTestId('pregnancy-warning-signs');
    const line = screen.getByTestId('pregnancy-144');
    expect(line.textContent).toBe(PREGNANCY_144_LINE);
    expect(tel(line, '144')).not.toBeNull();
    expect(card.textContent!.indexOf('Call 144')).toBeLessThan(card.textContent!.indexOf('Call now, day or night'));
    expect(card.textContent).not.toMatch(/In an emergency, call 144\./);
    expect(card.textContent).not.toMatch(/Sudden breathlessness, or breathlessness with chest pain/);
  });
  it('recovery check-in: the always-visible line has tappable 144s, chest pain first, and the out-of-hours fallback', () => {
    render(<PostpartumRecoveryCheckin birthDate={new Date(2026, 10, 1)} now={new Date(2026, 10, 10)} />);
    const p = screen.getByText(/Chest pain, sudden difficulty breathing, a fit \(seizure\), fainting/).closest('p')!;
    expect(p.querySelectorAll('a[href="tel:144"]').length).toBe(4);
    expect(p.textContent).toMatch(/a painful swollen leg or a severe headache: call your doctor or 144 now/);
    // Self-harm: its own sentence with the shared steps (medical review MUST 2).
    expect(p.textContent).toContain(`Thoughts of harming yourself or your baby, even once, are a reason to talk to someone now, not to wait. You will not be judged. ${STEPS}`);
    expect(tel(p, '143')).not.toBeNull();
    expect(p.textContent).toMatch(/call your midwife or doctor today\. If you cannot reach them today, go to a hospital emergency department\./);
  });
  it('recovery check-in banner: chest pain ticked = "call 144 now", tappable', () => {
    render(<PostpartumRecoveryCheckin birthDate={new Date(2026, 10, 1)} now={new Date(2026, 10, 10)} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Chest pain, or sudden difficulty breathing/ }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner.textContent).toMatch(/^Chest pain, sudden difficulty breathing, a fit \(seizure\), fainting, or feeling faint or dizzy with bleeding: call 144 now\./);
    expect(banner.textContent).toMatch(/needs help now/);
    expect(tel(banner, '144')).not.toBeNull();
  });
});

describe('recovery check-in: self-harm alone', () => {
  it('banner: the shared lead and steps, tappable, not "Call your doctor or 144 now"', () => {
    render(<PostpartumRecoveryCheckin birthDate={new Date(2026, 10, 1)} now={new Date(2026, 10, 10)} />);
    fireEvent.click(screen.getByRole('button', { name: 'I have thoughts of harming myself' }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner.textContent).not.toMatch(/Call your doctor or 144 now/);
    expect(banner.textContent).toMatch(/^Thoughts of harming yourself or your baby, even once, are a reason to talk to someone now/);
    const steps = screen.getByTestId('recovery-self-harm-steps');
    expect(steps.textContent).toBe(STEPS);
    for (const n of ['143', '+41800143000', '144']) expect(tel(steps, n), n).not.toBeNull();
  });
  it('pain "Strong, or getting worse": a same-day banner, no extra checkbox', () => {
    render(<PostpartumRecoveryCheckin birthDate={new Date(2026, 10, 1)} now={new Date(2026, 10, 10)} />);
    expect(screen.queryByRole('checkbox', { name: /strong or getting worse/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Strong, or getting worse' }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner.textContent).toMatch(/^Call your midwife or doctor today\. If you cannot reach them today, go to a hospital emergency department\./);
  });
});

describe('Emergency contacts page', () => {
  it('shows tappable 144, 143, its English line and 145 above her contacts; no 147 for an adult', async () => {
    localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ dateOfBirth: '1990-01-01' }));
    const { default: Emergency } = await import('@/pages/dashboard/Emergency');
    render(<MemoryRouter><Emergency /></MemoryRouter>);
    const block = screen.getByTestId('emergency-numbers');
    for (const n of ['144', '143', '+41800143000', '145']) expect(tel(block, n), n).not.toBeNull();
    expect(tel(block, '147')).toBeNull();
  });
  it('147, for children and young people, when the age is unknown', async () => {
    const { default: Emergency } = await import('@/pages/dashboard/Emergency');
    render(<MemoryRouter><Emergency /></MemoryRouter>);
    const block = screen.getByTestId('emergency-numbers');
    expect(tel(block, '147')).not.toBeNull();
    expect(block.textContent).toMatch(/147Pro JuventuteFor children and young people/);
  });
  it('147 for a minor', async () => {
    localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ dateOfBirth: '2012-01-01' }));
    const { default: Emergency } = await import('@/pages/dashboard/Emergency');
    render(<MemoryRouter><Emergency /></MemoryRouter>);
    expect(tel(screen.getByTestId('emergency-numbers'), '147')).not.toBeNull();
  });
});

describe('(1) EPDS item 10: the same steps as the mood card', () => {
  it('result card and toast', () => {
    render(<EpdsScreener mode="postpartum" />);
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    screen.getAllByRole('group').forEach((g, i) => {
      const b = within(g).getAllByRole('button');
      fireEvent.click(i === 9 ? b[1] : b[0]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Score it' }));
    expect(screen.getByText('Question 10 · please reach out now')).toBeInTheDocument();
    expect(document.body.textContent).toContain(STEPS);
    const arg = h.toast.mock.calls.at(-1)?.[0] as { description: string };
    expect(arg.description).toBe(`Saved. ${STEPS}`);
  });
});
