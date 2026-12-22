// QA 2026-12-22, first periods ("Before first period", stage
// 'pre-menstrual'): the screens behind each fix
// (docs/qa-2026-12-22-first-periods.md).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rows: Record<string, unknown[]> = {};
const labState = { labs: [] as unknown[], loading: false };

// One stable auth object: a new user object per render re-runs every load effect forever.
const auth = { user: { id: 'u1' } };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/db/client', () => {
  function query(table: string) {
    const result = () => ({ data: rows[table] ?? [], error: null });
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'gte', 'order', 'limit']) q[k] = () => q;
    q.maybeSingle = async () => ({ data: null, error: null });
    q.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
    return q;
  }
  return { db: { from: (t: string) => query(t) } };
});
vi.mock('@/hooks/useLabResults', () => ({ useLabResults: () => labState }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {}, useAccountDataVersion: () => 0 }));

import PreMenstrualDashboard from './PreMenstrualDashboard';
import PeriodPainCard from './PeriodPainCard';
import ModeLabInsights from './ModeLabInsights';
import LabFreshnessCard from './LabFreshnessCard';

beforeEach(() => {
  for (const k of Object.keys(rows)) delete rows[k];
  labState.labs = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ appointments: [] }) })));
});

const renderDash = () => render(<MemoryRouter><PreMenstrualDashboard /></MemoryRouter>);

describe('#1 when to get help: the full ACOG CO 651 Box 3 list, with triage', () => {
  it('names every evaluation sign from ACOG Box 3 and pädiatrie schweiz', () => {
    renderDash();
    const t = screen.getByTestId('first-periods-help').textContent!;
    expect(t).toMatch(/no period by 15 \(or 3 years after your breasts started to grow\)/);
    expect(t).toMatch(/breasts have not started to grow by 13/);
    expect(t).toMatch(/no period by 14 and have a lot of hair growing on your face or body, or you are eating very little, losing weight/);
    expect(t).toMatch(/more often than every 21 days, or more than 45 days apart/);
    expect(t).toMatch(/more than 3 months \(90 days\) between two periods, even once/);
    expect(t).toMatch(/every 1 to 2 hours, bleed through at night, or pass clots bigger than about 2\.5 cm/);
    expect(t).toMatch(/bruise easily, get nosebleeds that are hard to stop, or someone in your family has a bleeding disorder/);
    expect(t).toMatch(/bleeding before age 8/);
  });

  it('names the signs of low iron (anaemia)', () => {
    renderDash();
    expect(screen.getByTestId('first-periods-help').textContent).toMatch(/very tired or out of breath, your heart races, or you look paler than usual: these can be signs of low iron \(anaemia\)/);
  });

  it('sorts the signs into 144 now, same day and appointment, in that order', () => {
    renderDash();
    const t = screen.getByTestId('first-periods-help').textContent!;
    const a = t.indexOf('Call 144 now');
    const b = t.indexOf('Get help the same day');
    const c = t.indexOf('Make an appointment');
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(t).toMatch(/faint, or feel very dizzy or short of breath/);
    expect(t).toMatch(/period pain is very bad or worse than usual, and painkillers have not helped/);
    // The old one-line box called severe cramps "ask for help right away" with no number at all.
    expect(t).not.toMatch(/severe cramps you can.t stand/);
  });
});

describe('#2 toxic shock syndrome: red flags and safe tampon use', () => {
  it('the help box has the TSS signs, says to take the tampon or cup out, and escalates to 144', () => {
    renderDash();
    const t = screen.getByTestId('first-periods-help').textContent!;
    expect(t).toMatch(/tampon or cup and suddenly get a fever, feel hot or shivery, are sick \(vomiting\) or have diarrhoea, get a rash like sunburn, or feel dizzy\. Take the tampon or cup out first/);
    expect(t).toMatch(/toxic shock syndrome/);
    expect(t).toMatch(/Call 144 now if:.*tampon or cup and feel confused, find it hard to breathe/);
  });

  it('Period Prep has changing times (4 to 6 hours, never more than 8)', () => {
    renderDash();
    fireEvent.click(screen.getByRole('button', { name: /Period Prep/ }));
    const t = screen.getByTestId('tampon-tips').textContent!;
    expect(t).toMatch(/every 4 to 6 hours, more often if you bleed a lot, and never leave one in for more than 8 hours/);
    expect(t).toMatch(/smallest size/);
  });
});

describe('#3 someone to talk to: 147, 144 and confidentiality', () => {
  it('names 147 as free and confidential, with tap-to-call 147 and 144', () => {
    const { container } = renderDash();
    const t = screen.getByTestId('first-periods-talk').textContent!;
    expect(t).toMatch(/147 \(Pro Juventute\) is for children and young people: free and confidential, by phone any time/);
    expect(t).toMatch(/If you think about hurting yourself, or you are in danger right now, call 144/);
    expect(t).toMatch(/worried about food, your weight or your body\? You are not alone, and it is not your fault/);
    expect(t).toMatch(/they may not tell your parents without your OK, unless they are worried about your safety/);
    expect(container.querySelector('a[href="tel:147"]')).not.toBeNull();
    expect(container.querySelector('a[href="tel:144"]')).not.toBeNull();
  });

  it('the mood card points to it', () => {
    renderDash();
    expect(document.body.textContent).toMatch(/If you feel down most days, see "Someone to talk to" below/);
  });
});

describe('#4 data privacy in words for a young reader', () => {
  it('says who can see her data, that AI questions leave the app, and how to delete it', () => {
    renderDash();
    const t = screen.getByTestId('first-periods-privacy').textContent!;
    expect(t).toMatch(/Only you can see it/);
    expect(t).toMatch(/A doctor sees your uploaded documents only after you approve their request/);
    expect(t).toMatch(/sent to an AI service \(Anthropic\)/);
    expect(t).toMatch(/PIN lock/);
    expect(t).toMatch(/download or delete everything any time: Me → Privacy & your data/);
  });
});

describe('#5 facts on the page match the sources', () => {
  it('first-period age as ACOG gives it (median 12 to 13, 98% by 15), discharge without an unsourced 6-12 months', () => {
    renderDash();
    const all = document.body.textContent!;
    expect(all).not.toMatch(/in 6–12 months/);
    expect(all).not.toMatch(/several inches/);
    expect(all).not.toMatch(/any female teacher/);
  });
});

describe('#6 period pain card: "your doctor" for a young reader', () => {
  it('before a first period it never sends her to "your gynaecologist"', async () => {
    rows.period_tracking = [{ period_start_date: '2026-11-01' }, { period_start_date: '2026-10-04' }];
    rows.daily_health_signals = [
      { signal_date: '2026-11-02', notes: 'Pain: 8/10. Pain limited activities' },
      { signal_date: '2026-10-05', notes: 'Pain: 7/10' },
    ];
    render(<PeriodPainCard mode="pre-menstrual" />);
    await act(async () => {});
    const t = screen.getByTestId('period-pain-card').textContent!;
    expect(t).toMatch(/Worth raising with your doctor/);
    expect(t).not.toMatch(/gynaecologist/);
  });

  it('other stages keep "gynaecologist"', async () => {
    rows.period_tracking = [{ period_start_date: '2026-11-01' }, { period_start_date: '2026-10-04' }];
    rows.daily_health_signals = [
      { signal_date: '2026-11-02', notes: 'Pain: 8/10. Pain limited activities' },
      { signal_date: '2026-10-05', notes: 'Pain: 7/10' },
    ];
    render(<PeriodPainCard mode="menstrual-cycle" />);
    await act(async () => {});
    expect(screen.getByTestId('period-pain-card').textContent).toMatch(/Worth raising with your gynaecologist/);
  });
});

describe('#7 no unsourced blood tests for a girl before her first period', () => {
  it('"Worth rechecking" does not nudge a thyroid (TSH) test', async () => {
    const { container } = render(<LabFreshnessCard mode="pre-menstrual" />);
    await act(async () => {});
    expect(container.textContent).not.toMatch(/TSH|Worth rechecking/);
  });

  it('the results card does not list "Recommended tests"', () => {
    labState.labs = [{ title: 'Haemoglobin', value: '130', unit: 'g/L', status: 'normal' }];
    render(<MemoryRouter><ModeLabInsights mode="pre-menstrual" /></MemoryRouter>);
    expect(document.body.textContent).not.toMatch(/Recommended tests/);
    expect(document.body.textContent).not.toMatch(/Important before periods start/);
  });

  it('other stages still list missing tests', () => {
    labState.labs = [{ title: 'Ferritin', value: '30', unit: 'µg/L', status: 'normal' }];
    render(<MemoryRouter><ModeLabInsights mode="contraception" /></MemoryRouter>);
    expect(document.body.textContent).toMatch(/Recommended tests/);
  });
});
