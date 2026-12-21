import { describe, it, expect } from 'vitest';
import {
  vomitWindowHours,
  VOMIT_WINDOW_TEXT,
  sicknessRule,
  SWISS_COMBINED_SOURCE, SOURCES_LINE,
  classifyLate, missedPillGuidance, hoursLateSince, choiceForHours, LATE_CHOICES,
  isPillType, MISSED_AFTER_HOURS, EC_OPTIONS, UNSURE_FOOTER, PILL_TYPES, RING_OUT_RULE, PATCH_OFF_RULE, EFFECTIVENESS_NOTE,
  LEAFLET_STRICTER_LINE, RING_PATCH_RULE_SOURCE, ringPatchGuidance, ringPatchWeek, COMBINED_MORE_THAN_7_HOURS,
  FIRST_PATCH_WARNING, EC_IN_DOUBT, ringPatchEcOptions, combinedLateRestartHours, nextPackDaysLate, lateRestartHours, nextPackDueHours,
  NEXT_PACK_MAYBE_LATE_LINE, NEXT_PACK_DUE_STEP, BREAK_PILL_NO_HORMONES_STEP, COMBINED_BREAK_RULE_LINE, COMBINED_RULE_LINE,
} from './missedPill';

describe('classifyLate: hour limits by pill type (Swiss IENK for the combined pill, FSRH for mini-pills)', () => {
  it('combined: less than 24 h late is late, 24 h one missed, 48 h two or more (IENK 8.2026: "< 48 Stunden" since the last pill)', () => {
    expect(classifyLate('combined', 0)).toBe('not-late');
    expect(classifyLate('combined', 12)).toBe('late');
    expect(classifyLate('combined', 12.5)).toBe('late');
    expect(classifyLate('combined', 23.9)).toBe('late');
    expect(classifyLate('combined', 24)).toBe('missed');
    expect(classifyLate('combined', 47.9)).toBe('missed');
    expect(classifyLate('combined', 48)).toBe('missed-2plus');
  });
  it('traditional mini-pill: missed at more than 3 h', () => {
    expect(classifyLate('pop-traditional', 3)).toBe('late');
    expect(classifyLate('pop-traditional', 3.1)).toBe('missed');
    expect(classifyLate('pop-traditional', 60)).toBe('missed');
  });
  it('desogestrel: missed at 12 h late or more (IENK 8.2026 p. 4: "< 36 Stunden" since the last pill = low risk)', () => {
    expect(classifyLate('pop-desogestrel', 11)).toBe('late');
    expect(classifyLate('pop-desogestrel', 11.9)).toBe('late');
    expect(classifyLate('pop-desogestrel', 12)).toBe('missed');
    expect(classifyLate('pop-desogestrel', 12.5)).toBe('missed');
  });
  it('drospirenone: missed at more than 24 h', () => {
    expect(classifyLate('pop-drospirenone', 24)).toBe('late');
    expect(classifyLate('pop-drospirenone', 25)).toBe('missed');
  });
  it('break-week pills never count as missed', () => {
    expect(classifyLate('combined', 60, 23)).toBe('break');
    expect(classifyLate('pop-drospirenone', 60, 25)).toBe('break');
    expect(classifyLate('pop-drospirenone', 60, 24)).toBe('missed');
    // Desogestrel has no break: every day is a hormone pill.
    expect(classifyLate('pop-desogestrel', 60, 27)).toBe('missed');
  });
});

describe('missedPillGuidance', () => {
  it('a late pill is still protected: take it now, no extra protection, no EC', () => {
    const g = missedPillGuidance('combined', 10);
    expect(g.title).toMatch(/still protected/);
    expect(g.extraProtection).toBeNull();
    expect(g.emergency).toBeNull();
    expect(g.footer).toBe(UNSURE_FOOTER);
  });
  it('combined, one missed in week 2: carry on, no EC, no condoms', () => {
    const g = missedPillGuidance('combined', 30, 10);
    expect(g.level).toBe('missed');
    expect(g.extraProtection).toBeNull();
    expect(g.emergency?.consider).toBe(false);
  });
  it('combined, 18 h late is still a late pill (IENK 8.2026), in any week', () => {
    for (const day of [3, 10, 17]) {
      const g = missedPillGuidance('combined', 18, day);
      expect(g.level).toBe('late');
      expect(g.emergency).toBeNull();
      expect(g.steps.join(' ')).toContain('Less than 24 hours late (less than 48 hours since your last pill) counts as a late pill');
    }
  });
  it('combined, one missed in week 1 or 3: low risk, no EC, no condoms, no skipped break (IENK 8.2026 "1 Pille: Niedriges Risiko")', () => {
    for (const day of [3, 17]) {
      const g = missedPillGuidance('combined', 30, day);
      expect(g.level).toBe('missed');
      expect(g.emergency?.consider).toBe(false);
      expect(g.emergency?.text).toMatch(/not needed after one missed pill if you took your pills correctly in the last 7 days \(or the 7 days before your break\)/);
      expect(g.emergency?.text).toContain('If you are unsure, or you would like it, emergency contraception is still recommended: ask a pharmacist.');
      expect(g.extraProtection).toBeNull();
      expect(g.steps.join(' ')).not.toMatch(/skip the break/);
    }
  });
  it('combined, first pill of a pack 24 h+ late (break too long): EC recommended + 7 days of condoms (IENK 8.2026 note)', () => {
    const g = missedPillGuidance('combined', 30, 1);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toMatch(/first pill of a new pack.*emergency contraception is recommended/);
    expect(g.extraProtection).toMatch(/7 days/);
  });
  it('combined, two+ missed in week 1: 7 days condoms and consider EC', () => {
    const g = missedPillGuidance('combined', 50, 3);
    expect(g.extraProtection).toMatch(/7 hormone pills/);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toContain(EC_OPTIONS);
  });
  it('combined, two+ missed in week 2: low risk with 7 days of condoms, no EC if the pills before were correct (IENK 8.2026)', () => {
    const g = missedPillGuidance('combined', 50, 10);
    expect(g.emergency?.consider).toBe(false);
    expect(g.emergency?.text).toMatch(/not needed if you took your pills correctly in the 7 days before the missed ones \(or the 7 days before your break\)/);
    expect(g.extraProtection).toMatch(/7 hormone pills/);
    expect(g.steps.join(' ')).not.toMatch(/skip the break/);
    expect(g.steps.join(' ')).toMatch(/more than 7 pills in a row, start a new pack/);
  });
  it('combined, one missed, pack day unknown: names the late-restart risk', () => {
    const g = missedPillGuidance('combined', 30, null);
    expect(g.emergency?.text).toMatch(/first pill of a new pack .* emergency contraception is recommended/);
    expect(g.extraProtection).toMatch(/first pill of a new pack/);
  });
  it('combined, two+ missed, pack day unknown: names the week-1 risk', () => {
    const g = missedPillGuidance('combined', 50, null);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toMatch(/first week of the pack .* emergency contraception is recommended/);
  });
  it('drospirenone missed in week 1: EC question is about the 4 hormone-free days (FSRH POP 2022)', () => {
    const g = missedPillGuidance('pop-drospirenone', 30, 3);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toContain('4 hormone-free days before this pack');
    const later = missedPillGuidance('pop-drospirenone', 30, 10);
    expect(later.emergency?.text).toContain('before you have taken 7 pills in a row again');
  });
  it('combined, two+ missed in week 3: skip the break', () => {
    const g = missedPillGuidance('combined', 50, 17);
    expect(g.steps.join(' ')).toMatch(/skip the break/);
  });
  it('desogestrel / traditional missed: one pill only, EC if sex; condoms 7 days (desogestrel, Swiss) or 48 h', () => {
    for (const t of ['pop-desogestrel', 'pop-traditional'] as const) {
      const g = missedPillGuidance(t, MISSED_AFTER_HOURS[t] + 1);
      expect(g.steps[0]).toMatch(/take only one/);
      expect(g.extraProtection).toMatch(t === 'pop-desogestrel' ? /7 days/ : /2 days/);
      expect(g.emergency?.consider).toBe(true);
    }
  });
  it('drospirenone missed: 7 days condoms; late in pack skips the hormone-free pills', () => {
    const g = missedPillGuidance('pop-drospirenone', 30, 20);
    expect(g.extraProtection).toMatch(/7 days/);
    expect(g.steps.join(' ')).toMatch(/Skip the 4 pills/);
  });
  it('never names a product', () => {
    const all = PILL_TYPES.flatMap(t => [2, 8, 18, 36, 60].map(h => missedPillGuidance(t.id, h, 3)));
    const text = JSON.stringify(all);
    expect(text).not.toMatch(/NorLevo|ellaOne|Postinor|Cerazette|Slynd|Slinda|Microlut|levonelle/i);
  });
});

describe('hours late helpers', () => {
  it('counts hours since the usual time on the due day', () => {
    expect(hoursLateSince('2026-11-25', '21:00', new Date(2026, 10, 26, 9, 0))).toBe(12);
    expect(hoursLateSince('2026-11-26', '21:00', new Date(2026, 10, 26, 9, 0))).toBe(0);
  });
  it('maps hours to the quick choice and back to the same band', () => {
    for (const c of LATE_CHOICES) expect(choiceForHours(c.hours)).toBe(c.id);
    expect(choiceForHours(11.9)).toBe('3-12');
    expect(choiceForHours(12)).toBe('12-24');
    expect(LATE_CHOICES.find(c => c.id === '3-12')?.label).toBe('3 to under 12 h');
    expect(choiceForHours(13)).toBe('12-24');
    expect(choiceForHours(24)).toBe('24-48');
    expect(choiceForHours(47)).toBe('24-48');
    expect(choiceForHours(48)).toBe('48plus');
  });
  it('validates stored pill types', () => {
    expect(isPillType('combined')).toBe(true);
    expect(isPillType('pill')).toBe(false);
    expect(isPillType(null)).toBe(false);
  });
});

describe('vomiting and diarrhoea (FSRH CHC 2019 7.2.4; FSRH POP 2022 9.1, 9.2, Table 2)', () => {
  it('combined 3 h; traditional mini-pill 2 h; desogestrel and drospirenone up to 4 h (the "3–4 hours" range)', () => {
    expect(vomitWindowHours('combined')).toBe(3);
    expect(vomitWindowHours('pop-traditional')).toBe(2);
    expect(vomitWindowHours('pop-desogestrel')).toBe(4);
    expect(vomitWindowHours('pop-drospirenone')).toBe(4);
    expect(VOMIT_WINDOW_TEXT['pop-traditional']).toBe('2 hours');
    expect(VOMIT_WINDOW_TEXT['pop-desogestrel']).toBe('3–4 hours');
    expect(VOMIT_WINDOW_TEXT['pop-drospirenone']).toBe('3–4 hours');
  });
  it('combined pill: vomiting within 3 h or severe diarrhoea for more than 24 h = follow the missed-pill steps', () => {
    expect(sicknessRule('combined')).toMatch(/within 3 hours.*severe diarrhoea for more than 24 hours.*missed-pill steps/);
  });
  it('mini-pill: take another pill of the same type as soon as possible; missed-pill steps only if it is later than 3 / 12 / 24 h', () => {
    const trad = sicknessRule('pop-traditional');
    expect(trad).toMatch(/vomit within 2 hours/);
    expect(trad).toMatch(/severe watery diarrhoea soon after one/);
    expect(trad).toMatch(/take another pill of the same type as soon as possible/);
    expect(trad).toMatch(/more than 3 hours after your usual time/);
    expect(sicknessRule('pop-desogestrel')).toMatch(/within 3–4 hours.*more than 12 hours after/);
    expect(sicknessRule('pop-drospirenone')).toMatch(/within 3–4 hours.*more than 24 hours after/);
    // Diarrhoea on a mini-pill has no time limit in FSRH and is not "counts as missed".
    for (const t of ['pop-traditional', 'pop-desogestrel', 'pop-drospirenone'] as const) {
      expect(sicknessRule(t)).not.toMatch(/counts like a missed pill|for more than 24 hours/);
    }
  });
});

describe('ring and patch summary lines (IENK 8.2026, changed 2026-12-21 from the leaflet limits)', () => {
  it('ring: 48 hours, not the leaflet 3 hours; week 1 EC, week 3 no ring-free week; IENK cited with the leaflet line', () => {
    expect(RING_OUT_RULE).toMatch(/out for less than 48 hours, rinse it/);
    expect(RING_OUT_RULE).not.toMatch(/3 hours/);
    expect(RING_OUT_RULE).toMatch(/new ring put in 24 hours or more late after the ring-free week \(8 days or more without a ring\) is high risk/);
    expect(RING_OUT_RULE).toMatch(/48 hours or more: put it back in and use condoms for 7 days/);
    expect(RING_OUT_RULE).toMatch(/in the first week, if you had sex without a condom in the last 5 days, emergency contraception is recommended/);
    expect(RING_OUT_RULE).toMatch(/third week, go straight on to your next ring with no ring-free week/);
    expect(RING_OUT_RULE).toContain('IENK, August 2026');
    expect(RING_OUT_RULE).toContain(LEAFLET_STRICTER_LINE);
  });
  it('patch: 48 hours, not the leaflet 24 hours; IENK cited with the leaflet line', () => {
    expect(PATCH_OFF_RULE).toMatch(/less than 48 hours, put on a new patch now/);
    expect(PATCH_OFF_RULE).not.toMatch(/less than 24 hours|off for 24 hours or more/);
    // Review blocker 2: the first patch after the break, 24 h late, is high risk.
    expect(PATCH_OFF_RULE).toMatch(/first patch after your patch-free week put on 24 hours or more late \(8 days or more without a patch\) is high risk even under 48 hours/);
    expect(PATCH_OFF_RULE).toMatch(/48 hours or more: put on a new patch and use condoms for 7 days/);
    expect(PATCH_OFF_RULE).toContain('IENK, August 2026');
    expect(PATCH_OFF_RULE).toContain(LEAFLET_STRICTER_LINE);
  });
  it('the leaflet line is the exact founder sentence', () => {
    expect(LEAFLET_STRICTER_LINE).toBe('Your product leaflet may be stricter; if in doubt ask a pharmacist.');
    expect(RING_PATCH_RULE_SOURCE).toContain('Notfallkontrazeption bei hormoneller Verhütung');
  });
  it('effectiveness note explains typical vs perfect use', () => {
    expect(EFFECTIVENESS_NOTE).toMatch(/lower number is typical use[\s\S]*higher number is perfect use/);
  });
});

describe('citation audit 2026-12-10', () => {
  it('the late-pill line matches the hour rule (desogestrel since 2026-12-21: less than 12 h late, IENK 8.2026)', () => {
    expect(classifyLate('pop-desogestrel', 11.9)).toBe('late');
    const steps = missedPillGuidance('pop-desogestrel', 11.9).steps.join(' ');
    expect(steps).toContain('Less than 12 hours late (less than 36 hours since your last pill) counts as a late pill');
    const missed = missedPillGuidance('pop-desogestrel', 12);
    expect(missed.title).toBe('Pill missed (12 hours late or more)');
    expect(missed.emergency?.text).toMatch(/^If you had sex without a condom in the last 5 days, emergency contraception is recommended/);
    // Traditional mini-pill keeps FSRH "up to 3 hours" and its own EC wording.
    expect(missedPillGuidance('pop-traditional', 3).steps.join(' ')).toContain('Up to 3 hours late counts as a late pill');
    expect(missedPillGuidance('pop-traditional', 3.1).emergency?.text).toMatch(/since the pill was due/);
  });
});

describe('combined pill: IENK 8.2026 replaces the 12-hour rule (guideline audit 2026-12-19), source labelled', () => {
  it('names the source as "IENK, August 2026" on every combined late or missed result and in the sources line', () => {
    expect(SWISS_COMBINED_SOURCE).toBe('IENK, August 2026');
    expect(SOURCES_LINE).toContain('IENK, August 2026');
    expect(SOURCES_LINE).not.toMatch(/pharmaSuisse|2021|12 hours/);
    for (const h of [6, 30, 60]) {
      const src = missedPillGuidance('combined', h, 10).ruleSource;
      expect(src).toContain('IENK, August 2026');
      expect(src).toMatch(/less than 24 hours late \(less than 48 hours since your last pill\)/);
      expect(src).not.toMatch(/12 hours/);
    }
    expect(MISSED_AFTER_HOURS.combined).toBe(24);
  });
  it('no Swiss-rule label on mini-pills, break pills or a pill that is not late', () => {
    expect(missedPillGuidance('pop-traditional', 6).ruleSource).toBeNull();
    expect(missedPillGuidance('combined', 0).ruleSource).toBeNull();
    expect(missedPillGuidance('combined', 30, 25).ruleSource).toBeNull();
  });
});

// Independent review 2026-12-21: pack-day boundaries and wording of the combined branch.
describe('combined pill: week boundaries (IENK 8.2026)', () => {
  const twoPlus = (day: number | null) => missedPillGuidance('combined', 50, day);
  it('day 7 is week 1 (EC recommended), day 8 is week 2 (not)', () => {
    expect(twoPlus(7).emergency?.consider).toBe(true);
    expect(twoPlus(7).emergency?.text).toMatch(/first week of the pack/);
    expect(twoPlus(8).emergency?.consider).toBe(false);
  });
  it('day 14 has no skipped break, day 15 and 21 do; day 22 is a break pill', () => {
    expect(twoPlus(14).steps.join(' ')).not.toMatch(/skip the break/);
    expect(twoPlus(15).steps.join(' ')).toMatch(/skip the break/);
    expect(twoPlus(21).steps.join(' ')).toMatch(/skip the break/);
    expect(classifyLate('combined', 50, 21)).toBe('missed-2plus');
    expect(classifyLate('combined', 50, 22)).toBe('break');
    expect(twoPlus(22).level).toBe('break');
  });
  it('two or more missed: the "in doubt" line and the >7 step (EC recommended) are there, and week 2-3 text does not contradict it', () => {
    for (const day of [3, 10, 17, null]) {
      const g = twoPlus(day);
      expect(g.emergency?.text).toContain('If you are unsure, or you would like it, emergency contraception is still recommended: ask a pharmacist.');
      expect(g.steps.join(' ')).toContain('If you missed more than 7 pills in a row, start a new pack instead and use condoms for 7 days; if you had sex without a condom in the last 5 days, emergency contraception is recommended.');
    }
    expect(twoPlus(10).emergency?.text).toMatch(/with no more than 7 pills missed, emergency contraception is not needed/);
  });
  it('one missed: "in the last 7 days (or the 7 days before your break)"', () => {
    expect(missedPillGuidance('combined', 30, 10).emergency?.text).toContain('if you took your pills correctly in the last 7 days (or the 7 days before your break)');
  });
});

// Ring and patch logic, IENK 8.2026 pp. 5-7 (2026-12-21). Every boundary below
// failed before the change (the app had no ring / patch logic, only the
// leaflet's 3 h / 24 h text).
describe('ring out / patch off: the 48-hour boundary (IENK "< 48 Stunden")', () => {
  for (const m of ['ring', 'patch'] as const) {
    it(`${m}: 47.9 h is low risk with no condoms; exactly 48 h needs 7 days of condoms`, () => {
      const under = ringPatchGuidance(m, 'out', 47.9, 1, false);
      expect(under.risk).toBe('low');
      expect(under.extraProtection).toBeNull();
      expect(under.emergency?.consider).toBe(false);
      const at = ringPatchGuidance(m, 'out', 48, 1);
      expect(at.risk).toBe('high');
      expect(at.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
      expect(at.emergency?.consider).toBe(true);
      expect(at.emergency?.text).toMatch(/If you had sex without a condom in the last 5 days, emergency contraception is recommended/);
    });
    it(`${m}: the leaflet limits (3 h ring, 24 h patch) are no longer the cut-off`, () => {
      expect(ringPatchGuidance(m, 'out', m === 'ring' ? 4 : 30, 2, false).extraProtection).toBeNull();
      expect(ringPatchGuidance(m, 'out', m === 'ring' ? 4 : 30, 2, false).risk).toBe('low');
    });
    it(`${m}: 48 h or more, week 2 and 3 low risk with condoms, week 1 high`, () => {
      expect(ringPatchGuidance(m, 'out', 60, 1).risk).toBe('high');
      expect(ringPatchGuidance(m, 'out', 60, 2).risk).toBe('low');
      expect(ringPatchGuidance(m, 'out', 60, 2).extraProtection).toMatch(/7 days/);
      expect(ringPatchGuidance(m, 'out', 60, 2).emergency?.consider).toBe(false);
      expect(ringPatchGuidance(m, 'out', 60, 3).risk).toBe('low');
      expect(ringPatchGuidance(m, 'out', 60, 3).steps.join(' ')).toMatch(m === 'ring' ? /no ring-free week/ : /next pack.*without a patch-free week/);
      expect(ringPatchGuidance(m, 'out', 60, 2).steps.join(' ')).not.toMatch(/free week/);
    });
    it(`${m}: week not known -> both branches shown, EC flagged`, () => {
      const g = ringPatchGuidance(m, 'out', 60, null);
      expect(g.risk).toBe('check');
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toMatch(/If this was in the first week/);
      expect(g.steps.join(' ')).toMatch(/If this was in the third week/);
    });
    it(`${m}: every result cites IENK and carries the leaflet line, and the in-doubt line`, () => {
      for (const [s, a] of [['out', 10], ['out', 60], ['late-start', 10], ['late-start', 30]] as const) {
        const g = ringPatchGuidance(m, s, a, 2, false);
        expect(g.ruleSource).toContain('IENK, August 2026');
        expect(g.ruleSource).toContain(LEAFLET_STRICTER_LINE);
        expect(g.emergency?.text).toContain('If you are unsure, or you would like it, emergency contraception is still recommended: ask a pharmacist.');
        expect(g.emergency?.text).toContain(`for someone using a ${m}`);
      }
    });
  }
});

describe('ring / patch: week boundaries from the cycle day', () => {
  it('days 1-7 week 1, 8-14 week 2, 15-21 week 3, 22-28 free week (null)', () => {
    expect(ringPatchWeek(0)).toBeNull();
    expect(ringPatchWeek(1)).toBe(1);
    expect(ringPatchWeek(7)).toBe(1);
    expect(ringPatchWeek(8)).toBe(2);
    expect(ringPatchWeek(14)).toBe(2);
    expect(ringPatchWeek(15)).toBe(3);
    expect(ringPatchWeek(21)).toBe(3);
    expect(ringPatchWeek(22)).toBeNull();
    expect(ringPatchWeek(null)).toBeNull();
  });
  it('day 7 -> high risk at 48 h, day 8 -> low; day 14 no skipped break, day 15 skipped', () => {
    const at = (day: number) => ringPatchGuidance('ring', 'out', 48, ringPatchWeek(day));
    expect(at(7).risk).toBe('high');
    expect(at(8).risk).toBe('low');
    expect(at(14).steps.join(' ')).not.toMatch(/no ring-free week/);
    expect(at(15).steps.join(' ')).toMatch(/no ring-free week/);
  });
});

describe('ring- / patch-free week too long (IENK: "≥ 24 Stunden", ≥ 8 days)', () => {
  for (const m of ['ring', 'patch'] as const) {
    it(`${m}: 23.9 h late low risk, no condoms; exactly 24 h high risk, 7 days of condoms, EC recommended`, () => {
      const under = ringPatchGuidance(m, 'late-start', 23.9);
      expect(under.risk).toBe('low');
      expect(under.extraProtection).toBeNull();
      expect(under.emergency?.consider).toBe(false);
      const at = ringPatchGuidance(m, 'late-start', 24);
      expect(at.risk).toBe('high');
      expect(at.extraProtection).toMatch(/7 days/);
      expect(at.emergency?.text).toMatch(/8 days or more.*emergency contraception is recommended/);
    });
    it(`${m}: not late -> nothing to do`, () => {
      expect(ringPatchGuidance(m, 'late-start', 0).risk).toBe('none');
      expect(ringPatchGuidance(m, 'out', 0).risk).toBe('none');
    });
  }
});

describe('same ring left in too long (IENK situation 2: > 3, > 4, > 5 weeks)', () => {
  const g = (days: number) => ringPatchGuidance('ring', 'worn-long', days);
  it('21 days is not too long; just over is 3-4 weeks (either option, no condoms)', () => {
    expect(g(21).risk).toBe('none');
    expect(g(21.5).risk).toBe('low');
    expect(g(21.5).extraProtection).toBeNull();
    expect(g(21.5).steps[0]).toMatch(/Either take the ring out and start your ring-free week now, or put in a new ring/);
  });
  it('28 days still 3-4 weeks; just over 28 = new ring, no break, 7 days of condoms, low risk', () => {
    expect(g(28).extraProtection).toBeNull();
    expect(g(28.5).risk).toBe('low');
    expect(g(28.5).extraProtection).toMatch(/7 days/);
    expect(g(28.5).steps[0]).toBe('Put in a new ring now and carry on without a ring-free week.');
  });
  it('35 days still low; just over 35 = high risk, EC recommended', () => {
    expect(g(35).risk).toBe('low');
    expect(g(35.5).risk).toBe('high');
    expect(g(35.5).emergency?.consider).toBe(true);
    expect(g(35.5).emergency?.text).toMatch(/more than 5 weeks.*emergency contraception is recommended/);
  });
});

describe('combined pill: real hours of 192 or more = more than 7 pills missed (review note 2026-12-21)', () => {
  it('191.9 h is two or more; 192 h is high risk directly', () => {
    expect(COMBINED_MORE_THAN_7_HOURS).toBe(192);
    expect(classifyLate('combined', 191.9, 10)).toBe('missed-2plus');
    expect(classifyLate('combined', 192, 10)).toBe('missed-8plus');
    const g = missedPillGuidance('combined', 192, 10);
    expect(g.title).toBe('More than 7 pills missed');
    expect(g.steps).toEqual(['Start a new pack now.']);
    expect(g.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toMatch(/emergency contraception is recommended/);
    expect(g.ruleSource).not.toBeNull();
  });
  it('week 2 at 191.9 h stays low risk (no EC flag); mini-pills are not affected', () => {
    expect(missedPillGuidance('combined', 191.9, 10).emergency?.consider).toBe(false);
    expect(classifyLate('pop-desogestrel', 200)).toBe('missed');
  });
  it('the sheet can reach it: "8 days or more" (review non-blocking 4); 48 h up to under 8 days stays two or more', () => {
    const eight = LATE_CHOICES.find(c => c.id === '8days');
    expect(eight?.label).toBe('8 days or more');
    expect(classifyLate('combined', eight!.hours, 10)).toBe('missed-8plus');
    expect(LATE_CHOICES.find(c => c.id === '48plus')?.label).toBe('48 h to under 8 days');
    expect(choiceForHours(191.9)).toBe('48plus');
    expect(choiceForHours(192)).toBe('8days');
  });
});

// Independent review 2026-12-21 (PASS WITH FIXES): blocker 2 and the wording fixes.
describe('patch: first patch after the patch-free week (IENK p. 7: "≥ 24 Stunden verspätet" = high risk)', () => {
  it('yes + 24 h late -> high risk (late-start branch); yes + 23.9 h -> low', () => {
    const at = ringPatchGuidance('patch', 'out', 24, null, true);
    expect(at.risk).toBe('high');
    expect(at.title).toBe('Patch-free week a day or more too long');
    expect(at.extraProtection).toMatch(/7 days/);
    expect(ringPatchGuidance('patch', 'out', 23.9, null, true).risk).toBe('low');
  });
  it('not asked (null) + under 48 h -> not low: the warning step, EC flagged', () => {
    const g = ringPatchGuidance('patch', 'out', 30, 2);
    expect(g.risk).toBe('check');
    expect(g.steps).toContain(FIRST_PATCH_WARNING);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toMatch(/If this was the first patch after your patch-free week, 24 hours late or more/);
  });
  it('no -> low risk, no warning; the ring never gets the patch warning', () => {
    const g = ringPatchGuidance('patch', 'out', 30, 2, false);
    expect(g.risk).toBe('low');
    expect(g.steps).not.toContain(FIRST_PATCH_WARNING);
    expect(ringPatchGuidance('ring', 'out', 30, 2, true).risk).toBe('low');
    expect(ringPatchGuidance('ring', 'out', 30, 2).steps).not.toContain(FIRST_PATCH_WARNING);
  });
});

describe('review wording fixes (non-blocking 1, 2, 3, 5, 6)', () => {
  it('UK claim only for a ring out / patch off', () => {
    expect(RING_PATCH_RULE_SOURCE).toContain('for a ring out or a patch off, the same 48-hour limit as UK guidance');
  });
  it('EC options: the method can weaken ulipristal (not the other way round); after 72 h ulipristal is the only one approved', () => {
    for (const t of [EC_OPTIONS, ringPatchEcOptions('ring'), ringPatchEcOptions('patch')]) {
      expect(t).toMatch(/can make the other type, ulipristal, work less well/);
      expect(t).toMatch(/more than 72 hours ago, ulipristal is the only emergency pill approved/);
    }
  });
  it('the in-doubt line says EC is still recommended (pill and ring)', () => {
    expect(EC_IN_DOUBT).toBe('If you are unsure, or you would like it, emergency contraception is still recommended: ask a pharmacist.');
    expect(missedPillGuidance('combined', 30, 10).emergency?.text).toContain(EC_IN_DOUBT);
    expect(ringPatchGuidance('ring', 'out', 60, 2).emergency?.text).toContain(EC_IN_DOUBT);
  });
  it('weeks 2-3: "in the 7 days before it came out (or before your ring-free week)"', () => {
    expect(ringPatchGuidance('ring', 'out', 60, 2).emergency?.text).toContain('if you used your ring correctly in the 7 days before it came out (or before your ring-free week)');
    expect(ringPatchGuidance('patch', 'out', 60, 3).emergency?.text).toContain('if you used your patches correctly in the 7 days before it came off or the change was due (or before your patch-free week)');
  });
  it('ring-in-too-long titles say "more than 3, up to 4" / "more than 4, up to 5"', () => {
    expect(ringPatchGuidance('ring', 'worn-long', 25).title).toBe('Ring in for more than 3, up to 4 weeks');
    expect(ringPatchGuidance('ring', 'worn-long', 32).title).toBe('Ring in for more than 4, up to 5 weeks');
  });
});

describe('combined pill: 192 h or more on a break day is a late restart, not "more than 7 in a row" (medical review 2026-12-21)', () => {
  it('pack day 25 at 191.9 h and 192 h -> late restart (next pack days late); mini-pills unchanged', () => {
    expect(classifyLate('combined', 191.9, 25)).toBe('late-restart');
    expect(classifyLate('combined', 192, 25)).toBe('late-restart');
    const g = missedPillGuidance('combined', 200, 25);
    expect(g.title).toBe('Your next pack is late');
    expect(g.emergency?.text).not.toMatch(/More than 7 pills were missed in a row/);
    expect(g.emergency?.text).toMatch(/^Your next pack is 4 days late/);
  });
  it('hormone-pill days at 192 h are still more than 7 missed', () => {
    expect(classifyLate('combined', 192, 21)).toBe('missed-8plus');
    expect(classifyLate('combined', 192, 10)).toBe('missed-8plus');
    expect(classifyLate('combined', 192)).toBe('missed-8plus');
  });
});

// IENK 8.2026 p. 3: "Wird die Einnahme nach der Pause um ≥ 24 Stunden verspätet
// wieder begonnen (≥ 9 vollständige Tage seit Einnahme der letzten aktiven
// Pille), gilt ... das Schwangerschaftsrisiko als hoch."
describe('combined pill: break-day pill so late that the next pack restarts 24 h or more late (IENK p. 3)', () => {
  const thresholds: [number, number][] = [[22, 192], [23, 168], [24, 144], [25, 120], [26, 96], [27, 72], [28, 48]];
  it('thresholds = (30 - pack day) x 24 = 216 h (9 full days) since the day-21 pill', () => {
    for (const [day, h] of thresholds) {
      expect(combinedLateRestartHours(day)).toBe(h);
      expect((day - 21) * 24 + h).toBe(9 * 24);
    }
    expect(combinedLateRestartHours(21)).toBeNull();
    expect(combinedLateRestartHours(null)).toBeNull();
    expect(combinedLateRestartHours(29)).toBeNull();
  });
  for (const [day, h] of thresholds) {
    it(`pack day ${day}: ${h - 0.1} h is still a break pill, ${h} h is a late restart (high risk)`, () => {
      expect(classifyLate('combined', h - 0.1, day)).toBe('break');
      expect(missedPillGuidance('combined', h - 0.1, day).title).toBe('This was a break-week pill');
      // Just under: still the break result; from 48 h (the "48 h to under 8
      // days" range) it carries the conditional next-pack line (blocker 1).
      const under = missedPillGuidance('combined', h - 0.1, day);
      if (h - 0.1 < 48) expect(under.emergency).toBeNull();
      else expect(under.steps).toContain(NEXT_PACK_MAYBE_LATE_LINE);
      expect(under.steps).toContain(NEXT_PACK_DUE_STEP); // next pack due, under a day overdue (non-blocking 1)
      expect(classifyLate('combined', h, day)).toBe('late-restart');
      const g = missedPillGuidance('combined', h, day);
      expect(g.level).toBe('late-restart');
      expect(g.title).toBe('Your next pack is late');
      expect(g.steps[0]).toBe('Start your next pack now: take its first pill today, then one a day at your usual time.');
      expect(g.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toMatch(/^Your next pack is 1 day late, so your break was longer than 7 days\. If you had sex without a condom in the last 5 days, emergency contraception is recommended/);
      expect(g.emergency?.text).toContain(EC_IN_DOUBT);
      expect(g.ruleSource).not.toBeNull();
    });
  }
  it('the reviewer\'s case: pack day 25 at 191.9 h is high risk, next pack 3 days late', () => {
    const g = missedPillGuidance('combined', 191.9, 25);
    expect(g.level).toBe('late-restart');
    expect(g.emergency?.text).toMatch(/^Your next pack is 3 days late/);
    expect(g.steps.join(' ')).not.toMatch(/break-week|does not change your protection/);
  });
  it('day count: day 28 at 48 h = 1 day, 71.9 h = 1 day, 72 h = 2 days; day 22 at 216 h = 2 days', () => {
    expect(nextPackDaysLate(48, 28)).toBe(1);
    expect(nextPackDaysLate(71.9, 28)).toBe(1);
    expect(nextPackDaysLate(72, 28)).toBe(2);
    expect(nextPackDaysLate(216, 22)).toBe(2);
  });
  it('the sheet buttons reach it: "48 h to under 8 days" (60 h) on day 28 is a late restart', () => {
    const h = LATE_CHOICES.find(c => c.id === '48plus')!.hours;
    expect(classifyLate('combined', h, 28)).toBe('late-restart');
  });
  for (const day of [22, 23, 24, 25, 26, 27]) {
    it(`blocker 1: "48 h to under 8 days" (60 h) on break day ${day} adds the conditional next-pack line and flags EC`, () => {
      const h = LATE_CHOICES.find(c => c.id === '48plus')!.hours;
      const g = missedPillGuidance('combined', h, day);
      expect(g.level).toBe('break');
      expect(g.steps[0]).toBe(NEXT_PACK_MAYBE_LATE_LINE);
      expect(g.steps[1]).toBe('This pill has no hormones; what matters is when your next pack starts.');
      expect(g.steps[1]).toBe(BREAK_PILL_NO_HORMONES_STEP);
      expect(NEXT_PACK_MAYBE_LATE_LINE).toBe('If your next pack should have started a day or more ago: start it now, use condoms for 7 days; if you had sex without a condom in the last 5 days, emergency contraception is recommended.');
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toContain(EC_IN_DOUBT);
    });
  }
  it('blocker 1: no conditional line under 48 h on a break day ("24-48 h" button, 36 h)', () => {
    const g = missedPillGuidance('combined', 36, 24);
    expect(g.steps).not.toContain(NEXT_PACK_MAYBE_LATE_LINE);
    expect(g.emergency).toBeNull();
  });
  it('non-blocking 1: next pack due now or under a day overdue -> "Your next pack should have started" step', () => {
    for (const [day, due] of [[22, 168], [25, 96], [28, 24]] as [number, number][]) {
      expect(nextPackDueHours('combined', day)).toBe(due);
      expect(missedPillGuidance('combined', due - 0.1, day).steps).not.toContain(NEXT_PACK_DUE_STEP);
      expect(missedPillGuidance('combined', due - 0.1, day).steps).toContain('Throw the missed one away and carry on, so your next pack starts on time.');
      const g = missedPillGuidance('combined', due, day);
      expect(g.level).toBe('break');
      expect(g.steps).toContain(NEXT_PACK_DUE_STEP);
      expect(NEXT_PACK_DUE_STEP).toBe('Your next pack should have started: take its first pill now.');
    }
  });
  it('non-blocking 3: "Your next pack is late" shows the 7-day-break line, not the 24-hours-late rule', () => {
    const g = missedPillGuidance('combined', 120, 25);
    expect(g.ruleSource).toBe(COMBINED_BREAK_RULE_LINE);
    expect(g.ruleSource).not.toBe(COMBINED_RULE_LINE);
    expect(COMBINED_BREAK_RULE_LINE).toMatch(/break lasts at most 7 days; starting the next pack 24 hours late or more \(9 days or more since your last hormone pill\) is high risk/);
    expect(missedPillGuidance('combined', 30, 10).ruleSource).toBe(COMBINED_RULE_LINE);
  });
  it('non-blocking 5: late restart tells her to leave out the missed break pills', () => {
    expect(missedPillGuidance('combined', 48, 28).steps).toEqual([
      'Start your next pack now: take its first pill today, then one a day at your usual time.',
      'Leave out any break pills you missed.',
    ]);
  });
  it('unknown pack day and pills without a break are not affected', () => {
    expect(classifyLate('combined', 100, null)).toBe('missed-2plus');
    expect(classifyLate('pop-desogestrel', 100, 28)).toBe('missed');
    expect(lateRestartHours('pop-desogestrel', 28)).toBeNull();
    expect(lateRestartHours('pop-traditional', 28)).toBeNull();
  });
});

describe('drospirenone 24/4: hormone-free day so late the next pack is a day or more late (non-blocking 2, app decision, IENK silent)', () => {
  const thresholds: [number, number][] = [[25, 120], [26, 96], [27, 72], [28, 48]];
  for (const [day, h] of thresholds) {
    it(`pack day ${day}: ${h - 0.1} h break, ${h} h missed (first-week result)`, () => {
      expect(lateRestartHours('pop-drospirenone', day)).toBe(h);
      expect(classifyLate('pop-drospirenone', h - 0.1, day)).toBe('break');
      expect(classifyLate('pop-drospirenone', h, day)).toBe('missed');
      const g = missedPillGuidance('pop-drospirenone', h, day);
      expect(g.title).toBe('Your next pack is late');
      expect(g.emergency?.text).toMatch(/emergency contraception is recommended: talk to a pharmacist today/);
      expect(g.emergency?.text).not.toMatch(/may be needed/);
      expect(g.steps[0]).toBe('Your next pack should have started: take its first pill now, then one a day at your usual time.');
      expect(g.steps).toContain('Leave out any pills without hormones you missed.');
      expect(g.extraProtection).toBe('Use condoms or avoid sex for the next 7 days.');
      expect(g.emergency?.consider).toBe(true);
      expect(g.emergency?.text).toMatch(/^Your next pack started late/);
    });
  }
  it('day 24 (last hormone pill) keeps the 24 h rule; 60 h button on day 25 adds the conditional line', () => {
    expect(lateRestartHours('pop-drospirenone', 24)).toBeNull();
    expect(classifyLate('pop-drospirenone', 25, 24)).toBe('missed');
    expect(missedPillGuidance('pop-drospirenone', 60, 25).steps[0]).toBe(NEXT_PACK_MAYBE_LATE_LINE);
    // re-review 1: the existing week-1 line says "recommended" too; hormone days keep the old title
    const w1 = missedPillGuidance('pop-drospirenone', 30, 3);
    expect(w1.emergency?.text).toMatch(/^The missed pill was in the first week of the pack\..*emergency contraception is recommended: talk to a pharmacist today/);
    expect(w1.title).toBe('Pill missed (more than 24 hours late)');
    expect(classifyLate('pop-drospirenone', 200, 26)).toBe('missed');
  });
});

describe('re-review 2: "does not change your protection" never sits next to a flagged EC box', () => {
  it('all pill types x all sheet buttons x pack days 1-28 and unknown', () => {
    let reassured = 0;
    for (const t of PILL_TYPES) {
      for (const c of LATE_CHOICES) {
        for (const day of [null, ...Array.from({ length: 28 }, (_, i) => i + 1)]) {
          const g = missedPillGuidance(t.id, c.hours, day);
          const reassures = g.steps.some(x => x.includes('does not change your protection'));
          if (reassures) reassured++;
          expect(reassures && g.emergency?.consider === true, `${t.id} ${c.id} day ${day}`).toBe(false);
        }
      }
    }
    expect(reassured).toBeGreaterThan(0);
  });
});
