// Cross-stage QA 2026-12-22 (docs/qa-2026-12-22-cross-stage.md): the same
// sign gets the same level and the same words in every stage. Each block
// failed on main before its fix.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHAT_EMERGENCY_RULE, FAINT_WHILE_BLEEDING, LINE_143_TEXT, NO_REACH_TODAY, PERIOD_PAIN_144, PERIOD_PAIN_NOW, PERIOD_PAIN_TODAY,
  POSTPARTUM_CHEST_144, POSTPARTUM_HEAVY_BLEEDING_LINE, PREGNANCY_144_LINE, PREGNANCY_NO_REACH_TODAY, SELF_HARM_144,
  selfHarmLead, selfHarmStepsText,
} from './helpNumbers';
import { FIRST_PERIODS_144, FIRST_PERIODS_NOW } from './firstPeriods';
import {
  DOCTOR_NOW_MESSAGE, ESTRANGED_LINE, MENTAL_STATE_LINE, RED_FLAGS, TODAY_MESSAGE, URGENT_MESSAGE, urgentHeadline, urgentWhyLine,
} from './postpartumRecovery';
import { CALL_NOW } from './pregnancyWarnings';
import { rankedTodayItems } from './todayItems';
import { IVF_144_LINE } from './ivfRedFlags';
import { EARLY_PREGNANCY_144_LINE } from './earlyPregnancyFlags';
import { buildChatSystemPrompt } from '../../api/_lib/research/chat-prompt';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const D = 'src/components/dashboard/';

describe('(1) thoughts of self-harm: "now" everywhere (was "today" on the mood card, EPDS and PMS, "now" in the check-in and for young readers)', () => {
  it('one set of steps: who now, 143 day and night with the English line, 144 if unsafe', () => {
    expect(selfHarmLead(true)).toMatch(/or your baby, even once, are a reason to get help now, not to wait\./);
    const t = selfHarmStepsText('your doctor or midwife');
    expect(t).toBe(`Call your doctor or midwife now, or Die Dargebotene Hand on ${LINE_143_TEXT}. ${SELF_HARM_144}`);
    expect(t).not.toMatch(/today/);
    expect(SELF_HARM_144).toBe('If you might act on these thoughts or feel unsafe now, call 144.');
  });
  it('the mood card, the EPDS result and toast and the PMS card use the shared steps, not their own copies', () => {
    for (const f of ['PostpartumDashboard.tsx', 'EpdsScreener.tsx', 'PmsCheckCard.tsx']) {
      const src = read(D + f);
      expect(src, f).toMatch(/SelfHarmSteps/);
      expect(src, f).not.toMatch(/talk to your doctor (or midwife )?today/i);
      expect(src, f).not.toMatch(/reason to get help today/);
    }
    expect(read(D + 'EpdsScreener.tsx')).toMatch(/selfHarmStepsText\(EPDS_WHO\)/);
    expect(read(D + 'EpdsScreener.tsx')).not.toMatch(/reach out today/);
  });
});

describe('(1) chest pain, sudden breathing trouble, fainting: 144 in every stage', () => {
  it('pregnancy after 12 weeks: 144 (was the maternity unit; IVF, early pregnancy and after the birth already said 144)', () => {
    expect(CALL_NOW.map(s => s.id)).not.toContain('breath');
    expect(PREGNANCY_144_LINE).toMatch(/^Call 144 straight away with chest pain, sudden difficulty breathing, if you faint, or if you are bleeding heavily \(soaking a pad soon after putting it on\)\.$/);
    // The same heavy-bleeding words as the early-pregnancy and IVF lines.
    expect(EARLY_PREGNANCY_144_LINE).toMatch(/bleeding heavily \(soaking a pad soon after putting it on\)/);
    expect(IVF_144_LINE).toMatch(/soaking a pad soon after putting it on/);
  });
  it('after the birth: a ticked chest flag gives "call 144 now" on the card and on Home', () => {
    expect(urgentHeadline(['chest'])).toBe(POSTPARTUM_CHEST_144);
    expect(urgentHeadline(['chest', 'heavy-bleeding'])).toBe(POSTPARTUM_CHEST_144);
    expect(POSTPARTUM_CHEST_144).toMatch(/call 144 now/);
    const row = rankedTodayItems('postpartum', { recoveryRedFlags: ['chest'] }).find(r => r.id === 'recovery-red-flag');
    expect(row?.label).toBe('Chest pain or breathing logged: call 144 now');
    expect(row!.label.length).toBeLessThanOrEqual(60);
  });
  it('other call-now flags keep the reviewed "call your doctor or 144 now"; heavy bleeding keeps its Home row', () => {
    expect(urgentHeadline(['self-harm'])).toBe(URGENT_MESSAGE);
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

describe('(4) out-of-hours fallback on "today" and "doctor now" lines', () => {
  it('after the birth', () => {
    expect(TODAY_MESSAGE).toBe(`Call your midwife or doctor today. ${NO_REACH_TODAY}`);
    expect(ESTRANGED_LINE).toContain(NO_REACH_TODAY);
    expect(DOCTOR_NOW_MESSAGE).toMatch(/If you cannot reach your doctor, go to a hospital emergency department\./);
    expect(MENTAL_STATE_LINE).toMatch(/If you cannot reach your doctor, go to a hospital emergency department\. If you or your baby may be in danger, call 144\.$/);
    expect(read(D + 'PostpartumLochiaCard.tsx')).toMatch(/Call your midwife or doctor today\. \{NO_REACH_TODAY\}/);
  });
  it('pregnancy lab results (HELLP, severe cholestasis): the maternity unit answers day and night', () => {
    const src = read(D + 'PersonalizedInsights.tsx');
    expect(src.match(/PREGNANCY_NO_REACH_TODAY/g)?.length).toBe(3); // import + 2 uses
    expect(PREGNANCY_NO_REACH_TODAY).toMatch(/maternity unit .* day and night/);
  });
});

describe('Ask AI: the same levels as the cards', () => {
  const p = buildChatSystemPrompt('', '');
  it('names the 144 signs, the 143 English line, 144 if unsafe and the out-of-hours fallback', () => {
    expect(p).toContain(CHAT_EMERGENCY_RULE);
    expect(p).toContain(LINE_143_TEXT);
    expect(p).toMatch(/chest pain, sudden difficulty breathing, fainting/);
    expect(p).toMatch(/if she cannot reach them, she should go to a hospital emergency department/);
    expect(p).toMatch(/144 if she might act on these thoughts or feels unsafe/);
  });
});
