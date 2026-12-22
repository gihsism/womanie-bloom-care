// Accessibility pass 2026-12-22 on the safety surfaces: tap-to-call links
// (name, size, link role), alert roles, headings and landmarks, the 144
// line first on each red-flag card, and text that scales with text zoom.
// No medical text changes: each test also pins the visible text as it was.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const h = vi.hoisted(() => ({ toast: vi.fn(), user: { id: 'u1' } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/research/EvidenceNote', () => ({ default: () => null }));

import { SelfHarmSteps, Tel143, Tel143English, Tel144, With144 } from '@/components/HelpNumbers';
import { pregnancy144Line } from '@/lib/helpNumbers';
import PregnancyWarningSignsCard from './PregnancyWarningSignsCard';
import IvfWarningSignsCard from './ivf/IvfWarningSignsCard';
import PostpartumRecoveryCheckin from './PostpartumRecoveryCheckin';

const CALL_144 = '144, Ambulance';
const CALL_143 = '143, Die Dargebotene Hand';
const CALL_143_EN = '0800 143 000, Die Dargebotene Hand in English';
const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8');

beforeEach(() => { localStorage.clear(); h.toast.mockReset(); });

describe('(1) tap-to-call numbers', () => {
  it('are links (not buttons) with a name that says what they call, digits included', () => {
    render(<p><Tel144 /> <Tel143 /> <Tel143English /></p>);
    expect(screen.getByRole('link', { name: CALL_144 })).toHaveAttribute('href', 'tel:144');
    expect(screen.getByRole('link', { name: CALL_143 })).toHaveAttribute('href', 'tel:143');
    expect(screen.getByRole('link', { name: CALL_143_EN })).toHaveAttribute('href', 'tel:+41800143000');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    for (const a of screen.getAllByRole('link')) expect(a.tagName).toBe('A');
  });

  it('get the 44 x 44 px touch area (tap-target) without changing the sentence', () => {
    const { container } = render(<p><SelfHarmSteps who="your doctor" /></p>);
    expect(container.textContent).toBe('Call Die Dargebotene Hand on 143, day and night (in English: 0800 143 000, 6–11 pm), and call your doctor today. If you cannot reach them today, go to a hospital emergency department. If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.');
    const links = screen.getAllByRole('link');
    expect(links.map(a => a.getAttribute('aria-label'))).toEqual([CALL_143, CALL_143_EN, CALL_144]);
    for (const a of links) expect(a).toHaveClass('tap-target');
  });

  it('names do not start with "Call": the sentence around the link already says it', () => {
    const { container } = render(<p>Call <Tel144 /> now. Saving this note can wait.</p>);
    expect(screen.getByRole('link')).toHaveAccessibleName(CALL_144);
    expect(container.textContent).toBe('Call 144 now. Saving this note can wait.');
    for (const a of [CALL_144, CALL_143, CALL_143_EN]) expect(a).not.toMatch(/^call/i);
  });

  it('the tap-target utility gives at least 44 px each way', () => {
    const css = read('../../index.css');
    const rule = css.slice(css.indexOf('.tap-target::after'), css.indexOf('}', css.indexOf('.tap-target::after')));
    expect(rule).toMatch(/width:\s*max\(100%,\s*44px\)/);
    expect(rule).toMatch(/height:\s*max\(100%,\s*44px\)/);
  });

  it('the first-periods and maternity-unit call buttons get the touch area too', () => {
    expect(read('./PreMenstrualDashboard.tsx')).toMatch(/className="tap-target"><a href="tel:147">/);
    expect(read('./PreMenstrualDashboard.tsx')).toMatch(/className="tap-target"><a href="tel:144">/);
    expect(read('./PregnancyWarningSignsCard.tsx')).toMatch(/<Button asChild size="sm" className="tap-target gap-1.5">\s*<a href=\{`tel:/);
  });
});

describe('(5) the 144 line is the first thing read after the heading', () => {
  const afterHeading = (card: HTMLElement) => {
    const heading = within(card).getAllByRole('heading')[0];
    return (card.textContent ?? '').slice((card.textContent ?? '').indexOf(heading.textContent ?? '') + (heading.textContent ?? '').length);
  };

  it.each([[8], [30], [null]])('pregnancy card, week %s', week => {
    render(<PregnancyWarningSignsCard week={week} />);
    const card = screen.getByTestId('pregnancy-warning-signs');
    expect(afterHeading(card).startsWith(pregnancy144Line(week))).toBe(true);
    expect(within(card).getAllByRole('link')[0]).toHaveAccessibleName(CALL_144);
  });

  it('IVF warning signs', () => {
    render(<IvfWarningSignsCard phase="stimulation" />);
    const card = screen.getByTestId('ivf-warning-signs');
    expect(afterHeading(card)).toMatch(/^Call 144 straight away/);
    expect(within(card).getAllByRole('link')[0]).toHaveAccessibleName(CALL_144);
  });

  it('With144 keeps the sentence and puts the link on the number to call', () => {
    const { container } = render(<p><With144 text="If any 144 sign is there, call 144." /></p>);
    expect(container.textContent).toBe('If any 144 sign is there, call 144.');
    expect(screen.getByRole('link', { name: CALL_144 }).previousSibling?.textContent).toBe('If any 144 sign is there, call ');
  });
});

describe('(2) alert roles on the recovery check-in', () => {
  const birth = new Date(2026, 10, 1);
  const now = new Date(2026, 10, 10);
  const answerAllOk = () => {
    for (const label of ['Light, pink or brown', 'None or very little', 'Healing well', 'All fine', 'Broken, but I get enough rest', 'Mostly OK']) {
      fireEvent.click(screen.getByRole('button', { name: label }));
    }
  };

  it('the banner that appears when she ticks a red flag is an alert', () => {
    render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /painful, swollen/ }));
    expect(screen.getByRole('alert')).toBe(screen.getByTestId('recovery-urgent'));
  });

  it('the saved week\'s banner is not an alert again (after saving, and when she comes back)', () => {
    const { unmount } = render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /painful, swollen/ }));
    answerAllOk();
    fireEvent.click(screen.getByRole('button', { name: 'Save this week' }));
    expect(screen.getByTestId('recovery-urgent')).toHaveTextContent('144');
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();
    render(<PostpartumRecoveryCheckin birthDate={birth} now={now} />);
    expect(screen.getByTestId('recovery-urgent')).toHaveTextContent('144');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('static red-flag cards are not live regions', () => {
    render(<><PregnancyWarningSignsCard week={30} /><IvfWarningSignsCard phase="tww" /></>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('(4) emergency page: landmarks, headings, numbers', () => {
  const open = async () => {
    const { default: Emergency } = await import('@/pages/dashboard/Emergency');
    return render(<MemoryRouter><Emergency /></MemoryRouter>);
  };

  it('has a main landmark and a named region for the help numbers, with h1 then h2s', async () => {
    await open();
    expect(screen.getByRole('main')).toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Help numbers in Switzerland' });
    expect(region).toBe(screen.getByTestId('emergency-numbers'));
    expect(screen.getByRole('heading', { level: 1, name: 'Emergency contacts' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map(x => x.textContent)).toEqual(['Help numbers in Switzerland', 'Your contacts', 'Add a contact']);
  });

  it('144 is the first number; every number is a 44 px link named after the service', async () => {
    await open();
    const links = within(screen.getByRole('region', { name: 'Help numbers in Switzerland' })).getAllByRole('link');
    expect(links.map(a => a.getAttribute('aria-label'))).toEqual([
      CALL_144, CALL_143, CALL_143_EN, '145, Tox Info Suisse', '147, Pro Juventute',
    ]);
    expect(links.map(a => a.textContent)).toEqual(['144', '143', '0800 143 000', '145', '147']);
    for (const a of links) expect(a).toHaveClass('min-h-11', 'min-w-11');
  });

  it('a saved contact\'s number is a named link with a touch area', async () => {
    localStorage.setItem('womanie_emergency_contacts_u1', JSON.stringify([{ id: 'c1', name: 'Test Person', relationship: '', phone: '+41 79 000 00 00' }]));
    await open();
    const a = await screen.findByRole('link', { name: '+41 79 000 00 00, Test Person' });
    expect(a).toHaveAttribute('href', 'tel:+41 79 000 00 00');
    expect(a).toHaveClass('tap-target');
    expect(screen.getByRole('button', { name: 'Remove Test Person' })).toHaveClass('tap-target');
  });
});

describe('(6) text zoom: safety cards size text in rem, not px', () => {
  // Fixed px font sizes do not grow with the browser's text-size setting
  // (200% text zoom); rem sizes do. Same size as before at 100%.
  it.each([
    './PregnancyWarningSignsCard.tsx', './PostpartumRecoveryCheckin.tsx', './PostpartumLochiaCard.tsx', './BetaHcgTracker.tsx',
    './EpdsScreener.tsx', './PreMenstrualDashboard.tsx', './PeriodPainCard.tsx', './PmsCheckCard.tsx', './PostpartumDashboard.tsx',
    '../../pages/dashboard/Emergency.tsx',
  ])('%s', p => {
    expect(read(p)).not.toMatch(/text-\[\d+px\]/);
  });
});
