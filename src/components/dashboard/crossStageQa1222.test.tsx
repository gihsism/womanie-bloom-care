// Cross-stage QA 2026-12-22 (docs/qa-2026-12-22-cross-stage.md): tap-to-call
// numbers and the shared lines, rendered. Each block failed on main.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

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
    expect(container.textContent).toBe('Call your doctor now, or Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm). If you might act on these thoughts or feel unsafe now, call 144.');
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
    const p = screen.getByText(/Chest pain, sudden difficulty breathing, or feeling faint: call/).closest('p')!;
    expect(p.querySelectorAll('a[href="tel:144"]').length).toBe(3);
    expect(p.textContent).toMatch(/a severe headache or thoughts of harming yourself: call your doctor or 144 now/);
    expect(p.textContent).toMatch(/call your midwife or doctor today\. If you cannot reach them today, go to a hospital emergency department\./);
  });
  it('recovery check-in banner: chest pain ticked = "call 144 now", tappable', () => {
    render(<PostpartumRecoveryCheckin birthDate={new Date(2026, 10, 1)} now={new Date(2026, 10, 10)} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Chest pain, or sudden difficulty breathing/ }));
    const banner = screen.getByTestId('recovery-urgent');
    expect(banner.textContent).toMatch(/^Chest pain, sudden difficulty breathing, or feeling faint: call 144 now\./);
    expect(banner.textContent).toMatch(/needs help now/);
    expect(tel(banner, '144')).not.toBeNull();
  });
});

describe('(1) EPDS item 10: "now", the same steps as the mood card', () => {
  it('result card and toast', () => {
    render(<EpdsScreener mode="postpartum" />);
    fireEvent.click(screen.getByRole('button', { name: /Start/ }));
    screen.getAllByRole('group').forEach((g, i) => {
      const b = within(g).getAllByRole('button');
      fireEvent.click(i === 9 ? b[1] : b[0]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Score it' }));
    expect(screen.getByText('Question 10 · please reach out now')).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Call your doctor or midwife now, or Die Dargebotene Hand on 143, day and night \(in English: 0800 143 000, 6–11 pm\)\. If you might act on these thoughts or feel unsafe now, call 144\./);
    const arg = h.toast.mock.calls.at(-1)?.[0] as { description: string };
    expect(arg.description).toBe('Saved. Call your doctor or midwife now, or Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm). If you might act on these thoughts or feel unsafe now, call 144.');
  });
});
