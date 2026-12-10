import { describe, it, expect } from 'vitest';
import {
  vomitWindowHours,
  VOMIT_WINDOW_TEXT,
  sicknessRule,
  SWISS_COMBINED_SOURCE, SOURCES_LINE,
  classifyLate, missedPillGuidance, hoursLateSince, choiceForHours, LATE_CHOICES,
  isPillType, MISSED_AFTER_HOURS, EC_OPTIONS, UNSURE_FOOTER, PILL_TYPES, RING_OUT_RULE, PATCH_OFF_RULE, EFFECTIVENESS_NOTE,
} from './missedPill';

describe('classifyLate: hour limits by pill type (Swiss IENK for the combined pill, FSRH for mini-pills)', () => {
  it('combined: up to 12 h is late, over 12 h one missed, over 36 h two or more (IENK 2021, Swiss leaflets)', () => {
    expect(classifyLate('combined', 0)).toBe('not-late');
    expect(classifyLate('combined', 12)).toBe('late');
    expect(classifyLate('combined', 12.5)).toBe('missed');
    expect(classifyLate('combined', 23.9)).toBe('missed');
    expect(classifyLate('combined', 36)).toBe('missed');
    expect(classifyLate('combined', 36.5)).toBe('missed-2plus');
  });
  it('traditional mini-pill: missed at more than 3 h', () => {
    expect(classifyLate('pop-traditional', 3)).toBe('late');
    expect(classifyLate('pop-traditional', 3.1)).toBe('missed');
    expect(classifyLate('pop-traditional', 60)).toBe('missed');
  });
  it('desogestrel: missed at more than 12 h', () => {
    expect(classifyLate('pop-desogestrel', 11)).toBe('late');
    expect(classifyLate('pop-desogestrel', 12)).toBe('late');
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
  it('combined, one missed in week 1: EC if sex in the last 5 days and 7 days of condoms (IENK)', () => {
    const g = missedPillGuidance('combined', 18, 3);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toMatch(/last 5 days, emergency contraception is needed/);
    expect(g.extraProtection).toMatch(/7 days/);
  });
  it('combined, one missed in week 3: no EC, skip the break (IENK method A)', () => {
    const g = missedPillGuidance('combined', 18, 17);
    expect(g.emergency?.consider).toBe(false);
    expect(g.steps.join(' ')).toMatch(/skip the break/);
  });
  it('combined, two+ missed in week 1: 7 days condoms and consider EC', () => {
    const g = missedPillGuidance('combined', 50, 3);
    expect(g.extraProtection).toMatch(/7 hormone pills/);
    expect(g.emergency?.consider).toBe(true);
    expect(g.emergency?.text).toContain(EC_OPTIONS);
  });
  it('combined, two+ missed in week 2: EC needed too in Swiss guidance (stricter than FSRH)', () => {
    const g = missedPillGuidance('combined', 50, 10);
    expect(g.emergency?.consider).toBe(true);
    expect(g.steps.join(' ')).not.toMatch(/skip the break/);
  });
  it('combined, one missed, pack day unknown: names the week-1 risk', () => {
    const g = missedPillGuidance('combined', 18, null);
    expect(g.emergency?.text).toMatch(/first week of the pack .* emergency contraception is needed/);
    expect(g.extraProtection).toMatch(/first week/);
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
    expect(choiceForHours(12)).toBe('3-12');
    expect(choiceForHours(13)).toBe('12-24');
    expect(choiceForHours(36)).toBe('24-36');
    expect(choiceForHours(48)).toBe('36plus');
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

describe('ring and patch rules (leaflet limits, stricter than FSRH)', () => {
  it('ring: 3 hours, then 7 days of condoms', () => {
    expect(RING_OUT_RULE).toMatch(/less than 3 hours/);
    expect(RING_OUT_RULE).toMatch(/condoms for 7 days/);
    expect(RING_OUT_RULE).toMatch(/pharmacist/);
  });
  it('patch: 24 hours, then a new cycle and 7 days of condoms', () => {
    expect(PATCH_OFF_RULE).toMatch(/less than 24 hours/);
    expect(PATCH_OFF_RULE).toMatch(/new cycle, use condoms for 7 days/);
  });
  it('effectiveness note explains typical vs perfect use', () => {
    expect(EFFECTIVENESS_NOTE).toMatch(/lower number is typical use[\s\S]*higher number is perfect use/);
  });
});

describe('citation audit 2026-12-10', () => {
  it('the late-pill line matches the hour rule: exactly at the limit is still late ("up to", not "less than")', () => {
    expect(classifyLate('pop-desogestrel', 12)).toBe('late');
    const steps = missedPillGuidance('pop-desogestrel', 12).steps.join(' ');
    expect(steps).toContain('Up to 12 hours late counts as a late pill');
    expect(steps).not.toMatch(/Less than \d+ hours late/);
  });
});

describe('Swiss 12-hour rule for the combined pill: kept, source labelled', () => {
  it('names the source as "pharmaSuisse/IENK table, 2021" on every combined late or missed result and in the sources line', () => {
    expect(SWISS_COMBINED_SOURCE).toBe('pharmaSuisse/IENK table, 2021');
    expect(SOURCES_LINE).toContain('pharmaSuisse/IENK table, 2021');
    for (const h of [6, 18, 48]) {
      expect(missedPillGuidance('combined', h, 10).ruleSource).toContain('pharmaSuisse/IENK table, 2021');
    }
    expect(MISSED_AFTER_HOURS.combined).toBe(12);
  });
  it('no Swiss-rule label on mini-pills, break pills or a pill that is not late', () => {
    expect(missedPillGuidance('pop-traditional', 6).ruleSource).toBeNull();
    expect(missedPillGuidance('combined', 0).ruleSource).toBeNull();
    expect(missedPillGuidance('combined', 30, 25).ruleSource).toBeNull();
  });
});
