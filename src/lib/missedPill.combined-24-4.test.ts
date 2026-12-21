import { describe, it, expect } from 'vitest';
import {
  ACTIVE_DAYS, COMBINED_24_4_BREAK_RULE_LINE, COMBINED_24_4_MORE_THAN_7_HOURS, COMBINED_24_4_RULE_LINE, COMBINED_BREAK_RULE_LINE,
  COMBINED_RULE_LINE, DEFAULT_PILL_TYPE, LATE_CHOICES, MISSED_AFTER_HOURS, NEXT_PACK_DUE_STEP, NEXT_PACK_MAYBE_LATE_LINE,
  NEXT_PACK_MAYBE_LATE_LINE_24_4, PILL_TYPES, SOURCES_LINE, VOMIT_WINDOW_TEXT, BREAK_PILL_NO_HORMONES_STEP,
  EC_WEEK1_24_4, choiceForHours, lateChoices, classifyLate, isCombinedPill, isPillType, lateRestartHours, missedPillGuidance, nextPackDueHours, sicknessRule, vomitWindowHours,
} from './missedPill';

// Combined pill with 24 hormone pills + 4 without (follow-up NB 4, guideline
// audit 2026-12-19; changed 2026-12-21). Before, these packs ran as 21/7:
// pack days 22-24 (hormone pills) got the break-week result.
const T = 'combined-24-4' as const;
const btn = (id: string) => LATE_CHOICES.find(c => c.id === id)!.hours;

describe('combined 24/4: selectable, saved data unchanged', () => {
  it('is a pill type of its own; saved "combined" is still valid and still 21/7', () => {
    expect(isPillType(T)).toBe(true);
    expect(PILL_TYPES.map(t => t.id)).toContain(T);
    expect(PILL_TYPES.find(t => t.id === T)!.label).toBe('Combined pill (24 + 4)');
    expect(isPillType('combined')).toBe(true);
    expect(DEFAULT_PILL_TYPE).toBe('combined');
    expect(ACTIVE_DAYS.combined).toBe(21);
    expect(ACTIVE_DAYS[T]).toBe(24);
    expect(isCombinedPill(T) && isCombinedPill('combined') && !isCombinedPill('pop-drospirenone')).toBe(true);
    // An existing combined user on day 23 keeps the 21/7 break result.
    expect(classifyLate('combined', 18, 23)).toBe('break');
  });
  it('no brand names in any 24/4 text', () => {
    const texts = [PILL_TYPES.find(t => t.id === T)!.label, PILL_TYPES.find(t => t.id === T)!.hint, COMBINED_24_4_RULE_LINE, COMBINED_24_4_BREAK_RULE_LINE, NEXT_PACK_MAYBE_LATE_LINE_24_4, SOURCES_LINE];
    for (const c of LATE_CHOICES) for (const d of [null, 1, 7, 8, 14, 15, 22, 24, 25, 28]) {
      const g = missedPillGuidance(T, c.hours, d);
      texts.push(g.title, ...g.steps, g.extraProtection ?? '', g.emergency?.text ?? '', g.ruleSource ?? '');
    }
    for (const x of texts) expect(x).not.toMatch(/yaz|yasmin|zoely|eloine|nomegestrol/i);
  });
});

describe('combined 24/4: pack days 22-24 hold hormones (the bug)', () => {
  for (const day of [22, 23, 24]) {
    it(`day ${day}: a missed pill is a missed pill, not a break pill; 21/7 day ${day} stays a break pill`, () => {
      expect(classifyLate(T, 18, day)).toBe('missed');
      expect(missedPillGuidance(T, 18, day).title).toBe('One pill missed');
      expect(missedPillGuidance(T, 18, day).steps.join(' ')).not.toMatch(/does not change your protection/);
      expect(classifyLate('combined', 18, day)).toBe('break');
    });
  }
  it('day 25 is the first day without hormones', () => {
    expect(classifyLate(T, 18, 25)).toBe('break');
    expect(missedPillGuidance(T, 18, 25).title).toBe('This was a break-week pill');
  });
});

describe('combined 24/4: hour limits (Swiss leaflet, 12-hour window)', () => {
  it('11.9 h late, 12 h one missed, 35.9 h one, 36 h two or more, 179.9 h two or more, 180 h more than 7', () => {
    expect(MISSED_AFTER_HOURS[T]).toBe(12);
    expect(COMBINED_24_4_MORE_THAN_7_HOURS).toBe(180);
    expect(classifyLate(T, 0, 10)).toBe('not-late');
    expect(classifyLate(T, 11.9, 10)).toBe('late');
    expect(classifyLate(T, 12, 10)).toBe('missed');
    expect(classifyLate(T, 35.9, 10)).toBe('missed');
    expect(classifyLate(T, 36, 10)).toBe('missed-2plus');
    expect(classifyLate(T, 179.9, 10)).toBe('missed-2plus');
    expect(classifyLate(T, 180, 10)).toBe('missed-8plus');
    // 21/7 keeps its own limits.
    expect(classifyLate('combined', 12, 10)).toBe('late');
    expect(classifyLate('combined', 180, 10)).toBe('missed-2plus');
  });
  it('late result names the 12-hour rule; the rule line carries its source; 21/7 keeps the IENK line', () => {
    const g = missedPillGuidance(T, 8, 10);
    expect(g.title).toBe('Late, but you are still protected');
    expect(g.steps).toContain('Less than 12 hours late (less than 36 hours since your last pill) counts as a late pill, not a missed one.');
    expect(g.ruleSource).toBe(COMBINED_24_4_RULE_LINE);
    expect(COMBINED_24_4_RULE_LINE).toMatch(/12 hours late or more is a missed one \(Swiss pill leaflet for 24 \+ 4 pills; the Swiss pharmacists' guidance, IENK, August 2026, covers 21 \+ 7 pills only/);
    expect(missedPillGuidance(T, 18, 10).ruleSource).toBe(COMBINED_24_4_RULE_LINE);
    expect(missedPillGuidance('combined', 30, 10).ruleSource).toBe(COMBINED_RULE_LINE);
  });
  it('the sheet buttons: "3 to under 12 h" late, "12-24 h" one missed, "24-48 h" two or more, "8 days or more" more than 7', () => {
    expect(classifyLate(T, btn('3-12'), 10)).toBe('late');
    expect(classifyLate(T, btn('12-24'), 10)).toBe('missed');
    expect(classifyLate(T, btn('24-48'), 10)).toBe('missed-2plus');
    expect(classifyLate(T, btn('48plus'), 10)).toBe('missed-2plus');
    const g = missedPillGuidance(T, btn('8days'), 10);
    expect(g.level).toBe('missed-8plus');
    expect(g.title).toBe('More than 7 pills missed');
    expect(g.steps).toEqual(['Start a new pack now.']);
    expect(g.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
    expect(g.emergency?.consider).toBe(true);
  });
});

describe('combined 24/4: weeks 1 = days 1-7, 2 = days 8-14, 3 = days 15-24', () => {
  it('one missed on day 7: condoms 7 days and EC recommended (leaflet days 1-7); day 8: neither', () => {
    const d7 = missedPillGuidance(T, 18, 7);
    expect(d7.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
    expect(d7.emergency?.consider).toBe(true);
    expect(d7.emergency?.text).toMatch(/^The missed pill was in the first 7 days of the pack\. If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist \(pregnancy is possible\)\./);
    expect(d7.emergency?.text).not.toMatch(/last 7 days/);
    expect(d7.emergency?.text).not.toMatch(/not needed/);
    const d1 = missedPillGuidance(T, 18, 1);
    expect(d1.emergency?.consider).toBe(true);
    const d8 = missedPillGuidance(T, 18, 8);
    expect(d8.emergency?.consider).toBe(false);
    expect(d8.extraProtection).toMatch(/^If you did not take all your pills correctly in the 7 days before this one/);
    expect(d8.emergency?.text).toMatch(/^Emergency contraception is not needed if you took your pills correctly in the 7 days before the missed one\./);
    // 21/7, one missed on day 7: low risk (IENK "1 Pille"), unchanged.
    expect(missedPillGuidance('combined', 30, 7).emergency?.consider).toBe(false);
  });
  it('two or more on day 7 flagged, day 8 not; condoms until 7 in a row', () => {
    expect(missedPillGuidance(T, 60, 7).emergency?.consider).toBe(true);
    const d8 = missedPillGuidance(T, 60, 8);
    expect(d8.emergency?.consider).toBe(false);
    expect(d8.extraProtection).toBe('Use condoms or avoid sex until you have taken 7 hormone pills in a row.');
    expect(d8.steps.some(s => s.startsWith('If you missed more than 7 pills in a row'))).toBe(true);
  });
  it('day 14 keeps the 4 pills without hormones; days 15 and 24 skip them, for one or more missed', () => {
    const skip = (g: ReturnType<typeof missedPillGuidance>) => g.steps.some(s => s.startsWith('This was in days 15 to 24 of the pack: finish the hormone pills, leave out the 4 pills without hormones'));
    expect(skip(missedPillGuidance(T, 18, 14))).toBe(false);
    expect(skip(missedPillGuidance(T, 60, 14))).toBe(false);
    for (const d of [15, 21, 22, 24]) {
      expect(skip(missedPillGuidance(T, 18, d))).toBe(true);
      expect(skip(missedPillGuidance(T, 60, d))).toBe(true);
    }
    // 21/7 skips only for two or more, and only to day 21.
    expect(missedPillGuidance('combined', 30, 15).steps.join(' ')).not.toMatch(/skip the break/);
  });
  it('pack day unknown: flagged, conditional week-1 and days-15-24 lines, no "not needed" beside the flag', () => {
    for (const h of [18, 60]) {
      const g = missedPillGuidance(T, h, null);
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toMatch(/^Missed pill in the first 7 days of the pack: If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist/);
      expect(g.emergency?.text).not.toMatch(/not needed/);
      expect(g.steps.some(s => s.startsWith('If this was in days 15 to 24 of the pack'))).toBe(true);
      expect(g.extraProtection).not.toBeNull();
    }
  });
});

describe('combined 24/4: break days 25-28 and the late restart (next pack 12 h or more overdue)', () => {
  // (29 - day) x 24 + 12: the next pack's day 1 is due (29 - day) x 24 h after the missed pill was due.
  const cases: [number, number, number][] = [[25, 96, 108], [26, 72, 84], [27, 48, 60], [28, 24, 36]];
  for (const [day, due, restart] of cases) {
    it(`day ${day}: next pack due at ${due} h, late restart from ${restart} h`, () => {
      expect(nextPackDueHours(T, day)).toBe(due);
      expect(lateRestartHours(T, day)).toBe(restart);
      expect(classifyLate(T, restart - 0.1, day)).toBe('break');
      expect(classifyLate(T, restart, day)).toBe('late-restart');
      const before = missedPillGuidance(T, due - 0.1, day);
      expect(before.steps).not.toContain(NEXT_PACK_DUE_STEP);
      expect(missedPillGuidance(T, due, day).steps).toContain(NEXT_PACK_DUE_STEP);
      const g = missedPillGuidance(T, restart, day);
      expect(g.title).toBe('Your next pack is late');
      expect(g.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toMatch(/^Your next pack started 12 hours or more late, so your break was longer than 4 days; that counts like a missed pill in the first week\. If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist \(pregnancy is possible\)\./);
      expect(g.ruleSource).toBe(COMBINED_24_4_BREAK_RULE_LINE);
      expect(g.steps).toContain('Leave out any pills without hormones you missed.');
    });
  }
  it('21/7 and drospirenone thresholds unchanged', () => {
    expect([22, 25, 28].map(d => lateRestartHours('combined', d))).toEqual([192, 120, 48]);
    expect([25, 28].map(d => lateRestartHours('pop-drospirenone', d))).toEqual([120, 48]);
    expect(lateRestartHours(T, 24)).toBeNull();
    expect(lateRestartHours(T, 22)).toBeNull();
    expect(missedPillGuidance('combined', 48, 28).ruleSource).toBe(COMBINED_BREAK_RULE_LINE);
  });
  it('the 60 h button ("48 h to under 8 days"): days 25-26 break with the conditional 24/4 line first, day 27 a late restart', () => {
    for (const d of [25, 26]) {
      const g = missedPillGuidance(T, btn('48plus'), d);
      expect(g.level).toBe('break');
      expect(g.steps[0]).toBe(NEXT_PACK_MAYBE_LATE_LINE_24_4);
      expect(g.steps[1]).toBe(BREAK_PILL_NO_HORMONES_STEP);
      expect(g.steps).not.toContain(NEXT_PACK_MAYBE_LATE_LINE);
      expect(g.emergency?.consider).toBe(true);
      expect(g.steps.join(' ')).not.toMatch(/does not change your protection/);
    }
    expect(NEXT_PACK_MAYBE_LATE_LINE_24_4).toBe('If your next pack should have started 12 hours or more ago: start it now, use condoms for 7 days. If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist (pregnancy is possible).');
    expect(classifyLate(T, btn('48plus'), 27)).toBe('late-restart');
    expect(classifyLate(T, btn('48plus'), 28)).toBe('late-restart');
  });
  it('the 36 h button ("24-48 h"): day 28 a late restart; days 25-27 a plain break pill (real hours under 48 cannot reach 60)', () => {
    expect(classifyLate(T, btn('24-48'), 28)).toBe('late-restart');
    for (const d of [25, 26, 27]) {
      const g = missedPillGuidance(T, btn('24-48'), d);
      expect(g.level).toBe('break');
      expect(g.emergency).toBeNull();
      expect(g.steps[0]).toBe('The last pills in your pack have no hormones, so missing one does not change your protection.');
    }
  });
  it('the 200 h button ("8 days or more") on a break day is a late restart, not "more than 7 in a row"', () => {
    for (const d of [25, 26, 27, 28]) expect(classifyLate(T, btn('8days'), d)).toBe('late-restart');
  });
});

describe('combined 24/4: vomiting window from the leaflet', () => {
  it('"3–4 hours", counted to 4 h; 21/7 keeps 3 h', () => {
    expect(vomitWindowHours(T)).toBe(4);
    expect(VOMIT_WINDOW_TEXT[T]).toBe('3–4 hours');
    expect(sicknessRule(T)).toBe('Vomiting within 3–4 hours of a hormone pill, or severe diarrhoea, counts like a missed pill: follow the missed-pill steps.');
    expect(vomitWindowHours('combined')).toBe(3);
  });
});

describe('combined 24/4: no reassurance beside a flagged EC box', () => {
  it('every button x every pack day and unknown', () => {
    for (const c of LATE_CHOICES) {
      for (const day of [null, ...Array.from({ length: 28 }, (_, i) => i + 1)]) {
        const g = missedPillGuidance(T, c.hours, day);
        if (g.emergency?.consider) {
          const all = [...g.steps, g.emergency.text].join(' ');
          expect(all, `${c.id} day ${day}`).not.toMatch(/does not change your protection|Emergency contraception is not needed|still protected/);
        }
      }
    }
  });
});

describe('combined 24/4: review fixes (medical review 2026-12-21)', () => {
  it('fix 1: the sheet choice follows 180 h for 24/4 (179.9 h -> "48 h to under 7½ days", 180 h -> "7½ days or more"); 21/7 keeps 192 h', () => {
    expect(choiceForHours(179.9, T)).toBe('48plus');
    expect(choiceForHours(180, T)).toBe('8days');
    expect(choiceForHours(180, 'combined')).toBe('48plus');
    expect(choiceForHours(191.9, 'combined')).toBe('48plus');
    expect(choiceForHours(192, 'combined')).toBe('8days');
    expect(choiceForHours(180)).toBe('48plus');
    const c = lateChoices(T);
    expect(c.find(x => x.id === '48plus')!.label).toBe('48 h to under 7½ days');
    expect(c.find(x => x.id === '8days')!.label).toBe('7½ days or more');
    expect(c.map(x => x.hours)).toEqual(LATE_CHOICES.map(x => x.hours));
    expect(lateChoices('combined')).toBe(LATE_CHOICES);
    // real hours in 180-192 on a hormone day reach "more than 7" through the button
    const h = c.find(x => x.id === choiceForHours(185, T))!.hours;
    expect(classifyLate(T, h, 10)).toBe('missed-8plus');
  });
  it('fix 2: no 24/4 text says "last 7 days" about sex; every high-risk box says 5 days and 6–7 days -> pharmacist', () => {
    expect(EC_WEEK1_24_4).toBe('If you had sex without a condom in the last 5 days, emergency contraception is recommended; if it was 6–7 days ago, ask a pharmacist (pregnancy is possible).');
    for (const c of LATE_CHOICES) for (const d of [null, ...Array.from({ length: 28 }, (_, i) => i + 1)]) {
      const g = missedPillGuidance(T, c.hours, d);
      const all = [...g.steps, g.emergency?.text ?? ''].join(' ');
      expect(all, `${c.id} day ${d}`).not.toMatch(/sex without a condom in the last 7 days/);
      if (g.emergency?.consider) expect(all, `${c.id} day ${d}`).toMatch(/last 5 days/);
    }
    const two = missedPillGuidance(T, 60, 10);
    expect(two.steps.find(s => s.startsWith('If you missed more than 7 pills'))).toBe(`If you missed more than 7 pills in a row, start a new pack instead and use condoms for 7 days. ${EC_WEEK1_24_4}`);
  });
});
