// Cross-stage QA 2026-12-22 (docs/qa-2026-12-22-cross-stage.md): the same
// sign gets the same level and the same words in every stage. Each block
// failed on main before its fix.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHAT_EMERGENCY_RULE, EMERGENCY_PAGE_147, EMERGENCY_PAGE_NUMBERS, FAINT_WHILE_BLEEDING, ICP_MOVEMENTS_LINE, POSTPARTUM_NOW_LINE,
  PREGNANCY_EARLY_144_LINE, pregnancy144Line, shows147, LINE_143_TEXT, NO_REACH_TODAY, PERIOD_PAIN_144, PERIOD_PAIN_NOW, PERIOD_PAIN_TODAY,
  POSTPARTUM_CHEST_144, POSTPARTUM_HEAVY_BLEEDING_LINE, PREGNANCY_144_LINE, PREGNANCY_NO_REACH_TODAY, SELF_HARM_144,
  selfHarmLead, selfHarmStepsText,
} from './helpNumbers';
import { FIRST_PERIODS_144, FIRST_PERIODS_NOW, TALK_TO_SOMEONE } from './firstPeriods';
import {
  DOCTOR_NOW_MESSAGE, ESTRANGED_LINE, PAIN_WORSE_LINE, assessCheckin, MENTAL_STATE_LINE, RED_FLAGS, TODAY_MESSAGE, URGENT_MESSAGE, urgentHeadline, urgentWhyLine,
} from './postpartumRecovery';
import { CALL_NOW } from './pregnancyWarnings';
import { rankedTodayItems } from './todayItems';
import { IVF_144_LINE } from './ivfRedFlags';
import { EARLY_PREGNANCY_144_LINE } from './earlyPregnancyFlags';
import { buildChatSystemPrompt } from '../../api/_lib/research/chat-prompt';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const D = 'src/components/dashboard/';

describe('(1) thoughts of self-harm: one set of steps everywhere (medical review MUST 1, NHS three levels)', () => {
  it('143 now, the doctor today with the fallback, 144 if hurt / overdose / a plan / unsafe', () => {
    expect(selfHarmLead(true)).toBe('Thoughts of harming yourself or your baby, even once, are a reason to talk to someone now, not to wait. You will not be judged.');
    const t = selfHarmStepsText('your doctor or midwife');
    expect(t).toBe(`Call Die Dargebotene Hand on ${LINE_143_TEXT}, and call your doctor or midwife today. ${NO_REACH_TODAY} ${SELF_HARM_144}`);
    expect(SELF_HARM_144).toBe('If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.');
  });
  it('young readers: 147, with the same 144 conditions', () => {
    const teen = TALK_TO_SOMEONE.find(t => t.includes('hurting yourself'))!;
    expect(teen).toMatch(/call 147 now\. If you have hurt yourself or taken too many pills or medicines, if you have a plan, or if you are in danger right now, call 144\./);
  });
  it('after the birth: self-harm alone gets the shared lead (not "Call your doctor or 144 now") and its own Home row', () => {
    expect(urgentHeadline(['self-harm'])).toBe(selfHarmLead(true));
    expect(urgentWhyLine(['self-harm'])).toBeNull();
    expect(POSTPARTUM_NOW_LINE).not.toMatch(/harming/);
    const row = rankedTodayItems('postpartum', { recoveryRedFlags: ['self-harm'] })[0].label;
    expect(row).toBe('Self-harm thoughts logged: call 143 now, your doctor today');
    expect(row.length).toBeLessThanOrEqual(60);
    // A call-now flag still wins.
    expect(urgentHeadline(['self-harm', 'fever'])).toBe(URGENT_MESSAGE);
  });
  it('the mood card, the EPDS result and toast and the PMS card use the shared steps, not their own copies', () => {
    for (const f of ['PostpartumDashboard.tsx', 'EpdsScreener.tsx', 'PmsCheckCard.tsx']) {
      const src = read(D + f);
      expect(src, f).toMatch(/SelfHarmSteps/);
      expect(src, f).not.toMatch(/talk to your doctor (or midwife )?today/i);
      expect(src, f).not.toMatch(/reason to get help today/);
      expect(src, f).not.toMatch(/In an emergency, call 144/);
    }
    expect(read(D + 'EpdsScreener.tsx')).toMatch(/selfHarmStepsText\(EPDS_WHO\)/);
    expect(read(D + 'EpdsScreener.tsx')).not.toMatch(/reach out today/);
  });
});

describe('(1) chest pain, sudden breathing trouble, fainting: 144 in every stage', () => {
  it('pregnancy after 12 weeks: 144 (was the maternity unit); a fit; fainting split as NHS Healthier Together', () => {
    expect(CALL_NOW.map(s => s.id)).not.toContain('breath');
    expect(PREGNANCY_144_LINE).toBe('Call 144 straight away with chest pain, sudden difficulty breathing, a fit (seizure), heavy bleeding (soaking a pad soon after putting it on), or if you faint and do not come round within a minute, faint with chest pain, a racing heartbeat, bleeding or tummy pain, or are hurt in the fall. After any other faint, call the maternity unit.');
    expect(pregnancy144Line(30)).toBe(PREGNANCY_144_LINE);
    // Before 12 weeks (or unknown) the early-pregnancy line sends any faint and heavy bleeding to 144.
    expect(pregnancy144Line(8)).toBe(PREGNANCY_EARLY_144_LINE);
    expect(pregnancy144Line(null)).toBe(PREGNANCY_EARLY_144_LINE);
    expect(PREGNANCY_EARLY_144_LINE).toMatch(/a fit \(seizure\)/);
    expect(EARLY_PREGNANCY_144_LINE).toMatch(/if you faint/);
    // The same heavy-bleeding words as the early-pregnancy and IVF lines.
    expect(EARLY_PREGNANCY_144_LINE).toMatch(/bleeding heavily \(soaking a pad soon after putting it on\)/);
    expect(IVF_144_LINE).toMatch(/soaking a pad soon after putting it on/);
  });
  it('after the birth: a ticked chest flag gives "call 144 now" on the card and on Home', () => {
    expect(urgentHeadline(['chest'])).toBe(POSTPARTUM_CHEST_144);
    expect(urgentHeadline(['chest', 'heavy-bleeding'])).toBe(POSTPARTUM_CHEST_144);
    expect(POSTPARTUM_CHEST_144).toBe('Chest pain, sudden difficulty breathing, a fit (seizure), fainting, or feeling faint or dizzy with bleeding: call 144 now.');
    const row = rankedTodayItems('postpartum', { recoveryRedFlags: ['chest'] }).find(r => r.id === 'recovery-red-flag');
    expect(row?.label).toBe('Chest pain or breathing logged: call 144 now');
    expect(row!.label.length).toBeLessThanOrEqual(60);
  });
  it('other call-now flags keep the reviewed "call your doctor or 144 now"; heavy bleeding keeps its Home row', () => {
    expect(urgentHeadline(['fever'])).toBe(URGENT_MESSAGE);
    expect(urgentHeadline(['mental-state'])).toBe(DOCTOR_NOW_MESSAGE);
    expect(urgentHeadline(['breast'])).toBe(TODAY_MESSAGE);
    expect(rankedTodayItems('postpartum', { recoveryRedFlags: ['heavy-bleeding'] })[0].label).toBe('Heavy bleeding logged: call your doctor or 144 now');
  });
  it('the blood-pressure crisis toast names 144 (was "emergency services")', () => {
    const src = read(D + 'BloodPressureTracker.tsx');
    expect(src).not.toMatch(/emergency services/);
    expect(src).toMatch(/BP_CRISIS_144/);
  });
});

describe('(1) period pain: the first-periods levels in the cycle stages too', () => {
  it('fainting while bleeding is 144 with the same words; sudden very strong pain or pain with fever is "straight away" (was "same day")', () => {
    expect(FIRST_PERIODS_144[0]).toBe(FAINT_WHILE_BLEEDING);
    expect(PERIOD_PAIN_144).toBe(`Call 144 if ${FIRST_PERIODS_144[0]}.`);
    expect(FIRST_PERIODS_NOW).toContain('pain is sudden and very strong, or comes with a fever');
    expect(PERIOD_PAIN_NOW).toMatch(/^Sudden, very strong pain, or pain with a fever: get help straight away/);
    expect(PERIOD_PAIN_TODAY).toContain(NO_REACH_TODAY);
    const src = read(D + 'PeriodPainCard.tsx');
    expect(src).not.toMatch(/fainting or unusual bleeding: get help the same day/);
    expect(src).toMatch(/PERIOD_PAIN_PREGNANT_144/);
  });
});

describe('(3) heavy bleeding after the birth: one wording', () => {
  it('check-in, lochia card, lochia callout and milestone share the line; faint goes to 144', () => {
    expect(POSTPARTUM_HEAVY_BLEEDING_LINE).toMatch(/soaking a pad in an hour, or clots the size of an egg or bigger\): call your doctor or 144 now\. If you feel faint or dizzy, call 144\./);
    expect(RED_FLAGS.find(f => f.id === 'heavy-bleeding')?.label).toMatch(/soaking a pad in an hour, or clots the size of an egg or bigger/);
    for (const f of ['PostpartumDashboard.tsx', 'PostpartumLochiaCard.tsx']) {
      const src = read(D + f);
      expect(src, f).toMatch(/POSTPARTUM_HEAVY_BLEEDING_LINE/);
      expect(src, f).not.toMatch(/get medical help now/);
    }
  });
  it('the check-in banner says "now" under a "now" headline (was "needs to be seen today")', () => {
    expect(urgentWhyLine(['heavy-bleeding'])).toMatch(/needs help now/);
    expect(urgentWhyLine(['breast'])).toMatch(/needs to be seen today/);
  });
});

describe('postpartum pain "strong or getting worse": a same-day flag (NICE NG194)', () => {
  it('the answer raises the flag, same day with the fallback; it is not a checkbox', () => {
    const a = assessCheckin({ answers: { pain: 'worse' }, redFlags: [] });
    expect(a.urgent).toEqual(['pain-worse']);
    expect(urgentHeadline(['pain-worse'])).toBe(TODAY_MESSAGE);
    expect(PAIN_WORSE_LINE).toContain(NO_REACH_TODAY);
    expect(RED_FLAGS.find(f => f.id === 'pain-worse')?.fromAnswer).toBe(true);
    expect(rankedTodayItems('postpartum', { recoveryRedFlags: ['pain-worse'] })[0].label).toBe('You logged a warning sign: call your midwife or doctor today');
  });
});

describe('(4) out-of-hours fallback on "today" and "doctor now" lines', () => {
  it('after the birth', () => {
    expect(TODAY_MESSAGE).toBe(`Call your midwife or doctor today. ${NO_REACH_TODAY}`);
    expect(ESTRANGED_LINE).toContain(NO_REACH_TODAY);
    expect(DOCTOR_NOW_MESSAGE).toMatch(/If you cannot reach your doctor, go to a hospital emergency department\./);
    expect(MENTAL_STATE_LINE).toMatch(/If you cannot reach your doctor, go to a hospital emergency department\. If you or your baby may be in danger, call 144\.$/);
    expect(read(D + 'PostpartumLochiaCard.tsx')).toMatch(/Call your midwife or doctor today\. \{NO_REACH_TODAY\}/);
  });
  it('pregnancy lab results (HELLP, cholestasis 40 or more): the maternity unit answers day and night', () => {
    const src = read(D + 'PersonalizedInsights.tsx');
    expect(src.match(/PREGNANCY_NO_REACH_TODAY/g)?.length).toBe(3); // import + 2 uses
    expect(PREGNANCY_NO_REACH_TODAY).toMatch(/maternity unit .* day and night/);
  });
});

describe('Ask AI: the same levels as the cards', () => {
  const p = buildChatSystemPrompt('', '');
  it('names the 144 signs (a fit, fainting with ...), the self-harm steps, 147 for young users and the fallback', () => {
    expect(p).toContain(CHAT_EMERGENCY_RULE);
    expect(p).toContain(LINE_143_TEXT);
    expect(p).toMatch(/chest pain, sudden difficulty breathing, a fit \(seizure\), fainting with chest pain, breathlessness, bleeding or pain, or not coming round quickly/);
    expect(p).not.toMatch(/breathing, fainting,/);
    expect(p).toMatch(/if she cannot reach them, she should go to a hospital emergency department/);
    expect(p).toMatch(/her doctor or midwife today/);
    expect(p).toMatch(/144 if she has hurt herself or taken an overdose, has a plan, or might act on these thoughts or feels unsafe/);
    expect(p).toMatch(/For a young user, name 147 instead of 143/);
  });
});

describe('the HELLP and cholestasis insights (medical review MUST 4)', () => {
  const src = read(D + 'PersonalizedInsights.tsx');
  it('HELLP: "needs checking today", review today; a stricter threshold goes to the maternity unit now', () => {
    expect(src).not.toMatch(/needs immediate/);
    expect(src).toMatch(/needs checking today/);
    expect(src).toMatch(/This needs medical review today, not at your next visit\./);
    expect(src).toMatch(/platelets\.value < 100 && \(twiceUpper\(alt, 70\) \|\| twiceUpper\(ast, 70\)\)/);
    expect(src).toMatch(/call the maternity unit now/);
  });
  it('bile acids: moderate 40-99, severe 100 or more (RCOG GTG 43), and reduced movements to the maternity unit now', () => {
    expect(src).toMatch(/bileAcids\.value >= 100 \? 'Severe cholestasis/);
    expect(src).toMatch(/bileAcids\.value >= 40 \? 'Moderate cholestasis/);
    expect(src.match(/\$\{ICP_MOVEMENTS_LINE\}/g)?.length).toBe(2);
    expect(ICP_MOVEMENTS_LINE).toBe('If your baby moves less or differently, call the maternity unit now, day or night.');
  });
});

describe('Emergency contacts page: fixed Swiss numbers', () => {
  it('144, 143 with the English line, 145; 147 unless she is known to be 18 or over, labelled for young people', () => {
    expect(EMERGENCY_PAGE_NUMBERS.map(n => n.tel)).toEqual(['144', '143', '+41800143000', '145']);
    expect(EMERGENCY_PAGE_147.tel).toBe('147');
    expect(shows147(15)).toBe(true);
    expect(shows147(18)).toBe(false);
    expect(shows147(null)).toBe(true);
    expect(EMERGENCY_PAGE_147.when).toMatch(/^For children and young people/);
  });
});
