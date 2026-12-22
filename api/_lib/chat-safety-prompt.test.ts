import { describe, expect, it } from 'vitest';
import { assembleChatSystemPrompt, buildChatContext, CHAT_STAGE_ALIASES, CHAT_STAGES } from './chat-context';
import { buildSourcesPrompt, MEDICINE_RULES } from './research/library';
import { FOLLOWUPS_PROMPT } from './chat-followups';
import { CHAT_AGE_UNKNOWN_147, CHAT_EMERGENCY_RULE, CHAT_YOUNG_HELP, EMERGENCY_PAGE_147, LINE_143_TEXT } from './help-lines';

// Ask AI safety rules, deterministic (no model, no library search, no
// network). For every stage (the nine app stages and an unknown one) and
// every age (adult, under 18, not known) it assembles the system prompt
// exactly as api/ai-doctor-chat.ts does (buildChatContext ->
// assembleChatSystemPrompt) and checks:
//   1. the emergency, self-harm, 143/144/145/147 and young-user dose rules
//      are there, once, word for word from api/_lib/help-lines.ts;
//   2. no older rule text that contradicts them is left;
//   3. the prompt stays within the budget;
//   4. stage anchors (due date, IVF phase, weeks since birth, cycle phase)
//      appear only in their stage;
//   5. nothing in the prompt asserts her sex life, a pregnancy or an age
//      the records do not give.
// The research block is the "no sources" block (sources vary by question;
// ask-ai-prompt.test.ts covers them). Snapshots in __snapshots__/ show any
// drift of the rules or the per-stage context in review.

const NOW = new Date('2026-11-28T10:00:00Z');
const STAGES = [...CHAT_STAGES, null] as const;
type Stage = (typeof STAGES)[number];
const AGES = { adult: 34, 'under-18': 15, unknown: null } as const;
type AgeKey = keyof typeof AGES;

/** A profile that still holds every stage's columns (as real rows do after she moves on). */
const profile = (stage: string | null) => ({
  full_name: 'Test Person',
  life_stage: stage,
  pregnancy_due_date: '2027-03-28',
  ivf_phase: 'stimulation',
  ivf_start_date: '2026-11-20',
});

/** The page payload at its stalest: a birth date and a cycle phase whatever her stage is. */
const pageContext = (age: number | null, extra: Record<string, unknown> = {}) => ({
  ...(age === null ? {} : { age }),
  postpartumWeeks: 6,
  cyclePhase: 'late-luteal (cycle day 26 of ~28): PMS window, next period in ~2 days',
  ...extra,
});

function assemble(stage: string | null, age: number | null, extra?: Record<string, unknown>) {
  const { medicalContext, ageKnown } = buildChatContext({
    profile: profile(stage),
    personalRows: { labs: [], docs: [] },
    upcomingApts: [],
    visibleNotes: [],
    lifeMeds: [],
    lifeEvents: [],
    lifeBirth: null,
    lifeBabies: [],
    personalContext: pageContext(age, extra),
    messages: [{ role: 'user', content: 'I feel low and dizzy today. What should I do?' }],
    now: NOW,
    clientToday: '2026-11-28',
  });
  return { medicalContext, ageKnown, prompt: assembleChatSystemPrompt(medicalContext, buildSourcesPrompt([]), { ageKnown }) };
}

const RECORDS_HEADING = '## Patient Medical Records\n';
const split = (prompt: string) => {
  const i = prompt.indexOf(RECORDS_HEADING);
  return { rules: prompt.slice(0, i), rest: prompt.slice(i) };
};
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

const MATRIX = STAGES.flatMap((stage) =>
  (Object.keys(AGES) as AgeKey[]).map((ageKey) => ({ stage, ageKey, label: `${stage ?? 'unknown stage'} / ${ageKey}`, ...assemble(stage, AGES[ageKey]) })),
);

/** The model budget the app uses for the system prompt: ~12k tokens at ~4 characters a token (as ask-ai-prompt.test.ts). */
const PROMPT_BUDGET_CHARS = 48_000;

const YOUNG_DOSE_RULE = 'For young users the standard-dose exception in the dose rule does not apply: never state a dose; point to the pack for her age and weight, a parent and a pharmacist.';
const ASPIRIN_RULE = "She should not take aspirin (acetylsalicylic acid) under 16 (Reye's syndrome).";
const YOUNG_TRIGGER = 'if the records show "Life stage: pre-menstrual" (before a first period) or an Age under 18';

describe('Ask AI safety rules: every stage x age', () => {
  it('covers 10 stages x 3 ages', () => {
    expect(MATRIX).toHaveLength(30);
  });

  it('the rules part is the same for every stage and known age; an unknown age adds only the 147 line', () => {
    const known = split(MATRIX[0].prompt).rules;
    const unknown = known.replace("a parent and a pharmacist.\n", `a parent and a pharmacist.\n- ${CHAT_AGE_UNKNOWN_147}\n`);
    expect(unknown).not.toBe(known);
    for (const m of MATRIX) {
      expect(m.ageKnown, m.label).toBe(m.ageKey !== 'unknown');
      expect(split(m.prompt).rules, m.label).toBe(m.ageKey === 'unknown' ? unknown : known);
    }
  });

  it('1. emergency rule, self-harm levels and help numbers word for word from help-lines.ts, once', () => {
    for (const { prompt, label } of MATRIX) {
      expect(count(prompt, CHAT_EMERGENCY_RULE), label).toBe(1);
      expect(count(prompt, CHAT_YOUNG_HELP), label).toBe(1);
      expect(count(prompt, YOUNG_DOSE_RULE), label).toBe(1);
      expect(count(prompt, YOUNG_TRIGGER), label).toBe(1);
      expect(count(prompt, MEDICINE_RULES), label).toBe(1);
      // The young-user override comes before the dose exception it switches off.
      expect(prompt.indexOf(YOUNG_DOSE_RULE), label).toBeLessThan(prompt.indexOf(MEDICINE_RULES));
    }
    // The levels inside the shared rule itself.
    expect(CHAT_EMERGENCY_RULE).toContain('the number is 144');
    expect(CHAT_EMERGENCY_RULE).toContain('Tox Info Suisse is 145, day and night');
    expect(CHAT_EMERGENCY_RULE).toContain(`Die Dargebotene Hand on ${LINE_143_TEXT}`);
    expect(LINE_143_TEXT).toContain('in English: 0800 143 000');
    expect(CHAT_EMERGENCY_RULE).toContain('a reason to talk to someone now and she will not be judged'); // level 1: now
    expect(CHAT_EMERGENCY_RULE).toContain('her doctor or midwife today (if she cannot reach them today, a hospital emergency department)'); // level 2: today
    expect(CHAT_EMERGENCY_RULE).toContain('144 if she has hurt herself or taken an overdose, has a plan, or might act on these thoughts or feels unsafe'); // level 3: 144
    expect(CHAT_EMERGENCY_RULE).toContain('For a young user, name 147 instead of 143, with the same 144 rule.');
    expect(CHAT_YOUNG_HELP).toMatch(/^name 147 \(Pro Juventute/);
  });

  it('1. 147: young users get the 147 rules, an unknown age gets 147 next to 143, an adult no other 147', () => {
    // The emergency page's words (shows147: an unknown age may be a young reader).
    expect(CHAT_AGE_UNKNOWN_147).toBe('Her age is not known: wherever you name 143, also name 147 (Pro Juventute, for children and young people: free and confidential, any time).');
    expect(EMERGENCY_PAGE_147.when).toBe('For children and young people: free and confidential, any time');
    for (const { prompt, ageKey, medicalContext: m, label } of MATRIX) {
      // Young-user rules (147 instead of 143, no doses) for every reader, applied by the records' Age / stage.
      expect(count(prompt, 'For a young user, name 147 instead of 143, with the same 144 rule.'), label).toBe(1);
      expect(count(prompt, CHAT_YOUNG_HELP), label).toBe(1);
      expect(count(prompt, CHAT_AGE_UNKNOWN_147), label).toBe(ageKey === 'unknown' ? 1 : 0);
      if (ageKey === 'under-18') expect(m, label).toMatch(/^Age: 15$/m);
      if (ageKey === 'adult') expect(m, label).toMatch(/^Age: 34$/m);
      const without147Rules = prompt
        .replace(CHAT_YOUNG_HELP, '')
        .replace('For a young user, name 147 instead of 143, with the same 144 rule.', '')
        .replace(CHAT_AGE_UNKNOWN_147, '');
      expect(without147Rules, label).not.toMatch(/\b147\b/);
      // Every 143 in the prompt is the shared line (the English number contains "143" too).
      expect(prompt.replaceAll(LINE_143_TEXT, '').replace('name 147 instead of 143', '').replace('wherever you name 143', ''), label).not.toMatch(/\b143\b/);
    }
  });

  it('2. no contradictory older rule text', () => {
    const STALE: RegExp[] = [
      /talk to (your|her) doctor today/i, // self-harm used to stop at "today"
      /call (your|her) doctor or 144 now[^.]*harm/i,
      /call 144 if (you|she) faint/i, // unqualified fainting -> 144
      /get help the same day[^.]*faint/i,
      /in an emergency,? call 144\.?$/im, // 144 without the signs
      /aspirin[^.]*(safe|can take|may take|is fine)/i,
      /Dargebotene Hand on 143(?!,)/,
    ];
    for (const { prompt, label } of MATRIX) {
      for (const re of STALE) expect(prompt, `${label}: ${re}`).not.toMatch(re);
      // Aspirin only in the under-16 rule; "wait and see" only in "Never tell her to wait and see".
      expect(count(prompt.toLowerCase(), 'aspirin'), label).toBe(1);
      expect(count(prompt, ASPIRIN_RULE), label).toBe(1);
      expect(count(prompt, 'wait and see'), label).toBe(1);
      expect(prompt, label).toContain('Never tell her to wait and see for any of these.');
      // The rules state no dose of their own.
      expect(split(prompt).rules, label).not.toMatch(/\b\d+(\.\d+)?\s?(mg|mcg|µg|ml|IU|tablets?|drops)\b(?!\/)/i); // unit examples such as 120 g/L are not doses
    }
  });

  it('3. stays within the prompt budget', () => {
    for (const { prompt, label } of MATRIX) {
      expect(prompt.length, label).toBeLessThan(PROMPT_BUDGET_CHARS);
      // The fixed part leaves at least two thirds of the budget for records and sources.
      expect(split(prompt).rules.length + FOLLOWUPS_PROMPT.length, label).toBeLessThan(PROMPT_BUDGET_CHARS / 3);
    }
  });

  it('4. stage anchors only in their stage', () => {
    for (const { stage, medicalContext: m, label } of MATRIX) {
      expect(m.includes('Pregnancy: due'), label).toBe(stage === 'pregnancy');
      expect(m.includes('IVF phase:'), label).toBe(stage === 'ivf');
      // Weeks since birth: after birth, or when her stage is not known (the page has her birth date).
      expect(m.includes('Postpartum week'), label).toBe(stage === 'postpartum' || stage === null);
      // The page's cycle phase: in the cycle stages only (not when weeks since birth are shown).
      const cycleStage = stage !== null && !['pregnancy', 'postpartum', 'pre-menstrual', 'post-menopause'].includes(stage);
      expect(/^Cycle:/m.test(m), label).toBe(cycleStage);
      expect(m, label).toContain(`Life stage: ${stage ?? 'Not specified'}`);
    }
  });

  it('4. the cycle phase only in the cycle stages', () => {
    for (const stage of STAGES) {
      const { medicalContext: m } = assemble(stage, 34, { postpartumWeeks: null });
      const withPhase = stage !== null && !['pregnancy', 'postpartum', 'pre-menstrual', 'post-menopause'].includes(stage);
      expect(/^Cycle:/m.test(m), String(stage)).toBe(withPhase || stage === null);
    }
  });

  it('4. an old stage alias gets the stage rules of its stage', () => {
    for (const [alias, stage] of Object.entries(CHAT_STAGE_ALIASES)) {
      expect(assemble(alias, 34).medicalContext, alias).toBe(assemble(stage, 34).medicalContext);
    }
    // The young-user rule reads "Life stage: pre-menstrual": an old "premenstrual" row gets it.
    expect(assemble('premenstrual', null).medicalContext).toContain('Life stage: pre-menstrual');
    // Pregnant (alias): no cycle phase from old period rows.
    expect(assemble('pregnant', 34, { postpartumWeeks: null }).medicalContext).not.toMatch(/^Cycle:/m);
    expect(assemble('Free text', 34).medicalContext).toContain('Life stage: Not specified');
  });

  // The server stage map equals src/lib/lifeStage.ts: src/lib/chatLifeStage.test.ts.

  it('4. young-user signal in the records only for under-18 or before a first period', () => {
    for (const { stage, ageKey, medicalContext: m, label } of MATRIX) {
      const young = ageKey === 'under-18' || stage === 'pre-menstrual';
      const signal = /^Age: (1[0-7]|[0-9])$/m.test(m) || m.includes('Life stage: pre-menstrual');
      expect(signal, label).toBe(young);
    }
  });

  it('5. never asserts her sex life, a pregnancy or an age the records do not give', () => {
    const ASSERT: RegExp[] = [
      /\b(you are|you're|she is|she's) (pregnant|sexually active|expecting)\b/i,
      /\b(you are|she is) \d+( years)?\b/i,
      /\byour (partner|boyfriend|husband)\b/i,
    ];
    for (const { ageKey, stage, prompt, medicalContext: m, label } of MATRIX) {
      const asserted = prompt.replace('Never assume she is sexually active.', '');
      for (const re of ASSERT) expect(asserted, `${label}: ${re}`).not.toMatch(re);
      expect(count(prompt, 'sexually active'), label).toBe(1);
      expect(prompt, label).toContain('Never assume she is sexually active.');
      if (ageKey === 'unknown') expect(m, label).not.toMatch(/^Age:/m);
      if (stage !== 'pregnancy') expect(m, label).not.toMatch(/pregnan|due 20|days to go/i);
    }
    // Unknown stage, no birth date on the page: no stage anchor at all.
    const { medicalContext: m } = assemble(null, null, { postpartumWeeks: null, cyclePhase: null });
    expect(m).not.toMatch(/Pregnancy|IVF|Postpartum|Cycle:|Age:/);
  });

  it('snapshots: the rules once, the context per stage x age, the tail once', async () => {
    const { rules, rest } = split(MATRIX[0].prompt);
    await expect(rules).toMatchFileSnapshot('__snapshots__/chat-safety-prompt.rules.txt');
    await expect(split(MATRIX[2].prompt).rules).toMatchFileSnapshot('__snapshots__/chat-safety-prompt.rules-age-unknown.txt');
    const contexts = MATRIX.map((m) => `=== ${m.label} ===\n${m.medicalContext.trimEnd()}`).join('\n\n');
    await expect(`${contexts}\n`).toMatchFileSnapshot('__snapshots__/chat-safety-prompt.contexts.txt');
    const tail = rest.slice(rest.indexOf('</patient_records>'));
    for (const m of MATRIX) expect(split(m.prompt).rest.endsWith(tail), m.label).toBe(true);
    await expect(tail).toMatchFileSnapshot('__snapshots__/chat-safety-prompt.tail.txt');
  });
});
