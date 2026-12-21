// QA 2026-12-21 (menopause): failing-first tests for docs/qa-2026-12-21-menopause.md.
import { describe, it, expect } from 'vitest';
import { straw10Stage } from './straw10Stage';

const NOW = new Date(2026, 11, 21, 15, 0);
const day = (daysAgo: number) => {
  const d = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo);
  return { period_start_date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
};
const meno = { menopausalFsh: false, mode: 'menopause', now: NOW };
const menoFsh = { menopausalFsh: true, mode: 'menopause', now: NOW };
const post = { menopausalFsh: false, mode: 'post-menopause', now: NOW };

describe('#1 STRAW+10: a menopausal FSH with a period in the last 12 months is the late transition, not postmenopause', () => {
  it('FSH > 25 and a period 3 months ago → -1, never +1a', () => {
    const r = straw10Stage([day(90)], menoFsh);
    expect(r.stage).toBe('-1');
    expect(r.rationale).toMatch(/12 months without a period/);
  });
  it('FSH > 25 and 14 months without a period → postmenopause (+1b)', () => {
    expect(straw10Stage([day(430)], menoFsh).stage).toBe('+1b');
  });
});

describe('#2 STRAW+10 -1 = an interval of amenorrhoea of 60+ days, including the one running now', () => {
  it('3 regular periods, then nothing for 90 days → -1, not "cycles are still regular"', () => {
    const r = straw10Stage([day(146), day(118), day(90)], meno);
    expect(r.stage).toBe('-1');
    expect(r.rationale).toMatch(/90 days/);
  });
  it('one period 75 days ago → -1 (no longer "log 3 periods")', () => {
    expect(straw10Stage([day(75)], meno).stage).toBe('-1');
  });
  it('a 250-day gap between logged periods counts (gaps over 200 days were dropped)', () => {
    expect(straw10Stage([day(340), day(312), day(284), day(34), day(6)], meno).stage).toBe('-1');
  });
  it('59 days since the last of 3 regular periods → still -3b', () => {
    expect(straw10Stage([day(115), day(87), day(59)], meno).stage).toBe('-3b');
  });
});

describe('#3 a bleed after 12+ months without a period is bleeding after menopause', () => {
  // Medical review B2: on the Menopause page it is 'gap-bleed' (the gap may be a break in logging).
  it('Menopause page: 13-month gap, then a bleed 20 days ago → gap-bleed, not regular / too few', () => {
    const r = straw10Stage([day(500), day(472), day(444), day(20)], meno);
    expect(r.stage).toBe('gap-bleed');
    expect(r.rationale).toMatch(/after 13 months without one/);
  });
  it('After menopause page: a recent period is the bleed message even when the logs look irregular', () => {
    expect(straw10Stage([day(100), day(30), day(2)], post).stage).toBe('recent-bleed');
  });
});

describe('#4 STRAW+10 postmenopause: +1b is the second year, +1c to 5-8 years, +2 after', () => {
  it('13-24 months → +1b', () => {
    expect(straw10Stage([day(400)], meno).stage).toBe('+1b');
    expect(straw10Stage([day(720)], meno).stage).toBe('+1b');
  });
  it('3 to 8 years → +1c', () => {
    expect(straw10Stage([day(800)], meno).stage).toBe('+1c');
    expect(straw10Stage([day(365 * 6)], post).stage).toBe('+1c');
  });
  it('more than 8 years → +2', () => {
    expect(straw10Stage([day(365 * 9)], post).stage).toBe('+2');
  });
  it('12 months: says it counts only if no period was missed in the log', () => {
    expect(straw10Stage([day(370)], meno).rationale).toMatch(/not just none logged/);
  });
});

import { POST_MENOPAUSE_BLEED_TEXT } from './bodyMap';
import { lastPeriodTracker, hotFlashTrend } from './menopauseTracker';

describe('#5 bleeding after menopause is a red flag, not "worth checking"', () => {
  it('says it should be checked soon, even spotting or once', () => {
    expect(POST_MENOPAUSE_BLEED_TEXT).toMatch(/should be checked by your doctor soon/);
    expect(POST_MENOPAUSE_BLEED_TEXT).toMatch(/even spotting or just once/);
  });
});

describe('#6 hot-flash "Easing / Up" badge needs enough data and a real change', () => {
  const sig = (daysAgo: number, n: number) => {
    const d = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo);
    return { signal_date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, notes: `Hot flashes: ${n}` };
  };
  it('one logged day is no trend', () => {
    expect(hotFlashTrend([sig(0, 5)], NOW).trend).toBeNull();
  });
  it('4 vs ~3.7 a day is no trend (the old badge said "Up")', () => {
    const rows = [sig(0, 4), sig(1, 4), sig(2, 4), sig(10, 4), sig(11, 4), sig(12, 3)];
    expect(hotFlashTrend(rows, NOW).trend).toBeNull();
  });
  it('compares the last 7 days with the 3 weeks before (not with a 30-day mean that contains them)', () => {
    const rows = [sig(0, 2), sig(2, 2), sig(4, 2), sig(10, 6), sig(15, 6), sig(20, 6)];
    const t = hotFlashTrend(rows, NOW);
    expect(t.trend).toBe('down');
    expect(t.total7).toBe(6);
    expect(t.daysLogged7).toBe(3);
    expect(hotFlashTrend([sig(0, 6), sig(2, 6), sig(4, 6), sig(10, 2), sig(15, 2), sig(20, 2)], NOW).trend).toBe('up');
  });
});

describe('#8 the stage page last-period tracker uses the STRAW+10 60-day line, like the stage card above it', () => {
  it('90 days → late perimenopause (was "Perimenopause" until 180 days)', () => {
    expect(lastPeriodTracker(day(90).period_start_date, NOW)?.stageName).toBe('Late perimenopause');
  });
  it('59 days → still having periods', () => {
    expect(lastPeriodTracker(day(59).period_start_date, NOW)?.stageName).toBe('Still having periods');
  });
  it('365 days → menopause reached, with the "not just none logged" caveat', () => {
    const t = lastPeriodTracker(day(365).period_start_date, NOW);
    expect(t?.stageName).toBe('Menopause reached');
    expect(t?.stageDescription).toMatch(/not just none logged/);
  });
});

import { medicinePriority } from './menopauseInsights';
import { hrtStatus } from './hrtQuestions';
import { screeningStatus } from './screenings';

describe('#9 thyroid / growth hormone is not HRT', () => {
  it('"Thyroid hormone" and "Growth hormone" are other medicines; HRT names still count', () => {
    expect(medicinePriority('Thyroid hormone (levothyroxine)')).toBe(2);
    expect(medicinePriority('Growth hormone')).toBe(2);
    expect(medicinePriority('Hormone replacement therapy')).toBe(0);
    expect(medicinePriority('Hormone therapy patch')).toBe(0);
    expect(medicinePriority('Estradiol gel')).toBe(0);
  });
  it('the HRT questions do not say "I started Thyroid hormone"', () => {
    expect(hrtStatus([{ name: 'Thyroid hormone', started_on: '2026-10-01', active: true }], NOW).kind).toBe('none');
  });
});

describe('#10 screening due dates count calendar days', () => {
  it('the afternoon before the due day is "due in 1 day", not 0', () => {
    const st = screeningStatus({ lastDone: '2025-12-22' }, 12, new Date(2026, 11, 21, 15, 0));
    expect(st.daysUntilDue).toBe(1);
  });
  it('the afternoon after the due day is overdue', () => {
    const st = screeningStatus({ lastDone: '2025-12-20' }, 12, new Date(2026, 11, 21, 15, 0));
    expect(st.status).toBe('overdue');
    expect(st.daysUntilDue).toBe(-1);
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('#11-12 menopause nutrition card does not contradict its own sources', () => {
  const s = readFileSync(resolve(__dirname, '../components/dashboard/MenopauseNutrition.tsx'), 'utf8');
  it('vitamin D: no "a supplement is the most reliable path" next to the Endocrine Society 2024 citation', () => {
    expect(s).not.toMatch(/supplement is the most reliable path/);
    expect(s).toMatch(/ask your pharmacist or doctor whether you need a supplement/);
  });
  it('sleep: no dark chocolate at bedtime (it contains caffeine)', () => {
    expect(s).not.toMatch(/dark chocolate/);
  });
});
