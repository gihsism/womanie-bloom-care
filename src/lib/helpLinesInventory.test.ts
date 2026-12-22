// Inventory (cross-stage QA 2026-12-22, docs/qa-2026-12-22-cross-stage.md):
// every user-facing "144" in the app and the Ask AI prompt comes from a
// shared source. A component that writes its own "call 144" line fails here;
// add the line to one of SOURCES (and to the inventory doc) instead.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(__dirname, '../..');

/** The shared sources. Each one's help-number lines are pinned as a sorted snapshot below. */
const SOURCES = [
  'api/_lib/help-lines.ts', // cross-stage lines, Ask AI rule, Home rows, Emergency page
  'src/components/HelpNumbers.tsx', // the tap-to-call components
  'src/lib/earlyPregnancyFlags.ts', // late period, early pregnancy (QA 2026-12-22)
  'src/lib/firstPeriods.ts', // first periods, young readers (QA 2026-12-22)
  'src/lib/ivfRedFlags.ts', // IVF triage (QA 2026-12-22)
  'src/lib/postpartumRecovery.ts', // recovery check-in tiers (QA 2026-12-21)
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'node_modules' || n === 'model' || n === 'fixtures' ? [] : files(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

/** Comments out, line numbers kept. */
function stripComments(s: string): string {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ''))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

// A help number she is told to call (144, 143, 145, 147): not part of a
// longer number, an identifier (With144, IVF_144_LINE) or a test id
// ("pregnancy-144"); and foreign or generic emergency wording that should
// be a Swiss number instead. tel: links are the tap-to-call form.
const NUM = /(?<![\d.\w-])14[3457](?!\d|\.\d|\w|%)|emergency services|(?<![\d.\w-])(?:999|112)(?![\d\w])/gi;
const NOT_A_LINE = [
  /tel:\+?14[3457]/,
  /\b(low|high|median|min|max)\s*:\s*14[3457]/, // reference-range data
  /\/call 144\/i|indexOf\('144'\)/, // With144's own lookup
];
/** Whole lines that are data, not text: SVG paths, number tables, input placeholders. */
const DATA_LINE = /\bd="M|^\[[-\d]|placeholder=/;

/** Per file: the code lines (comments out, trimmed) that hold a help number. */
function inventory(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of [...files(join(root, 'src')), ...files(join(root, 'api'))]) {
    const rel = relative(root, f);
    stripComments(readFileSync(f, 'utf8')).split('\n').forEach(line => {
      if (DATA_LINE.test(line.trim())) return;
      const hits = [...line.matchAll(NUM)].filter(m => {
        const ctx = line.slice(Math.max(0, m.index! - 40), m.index! + 20);
        return !NOT_A_LINE.some(r => r.test(ctx));
      });
      if (hits.length) out.set(rel, [...(out.get(rel) ?? []), line.trim()]);
    });
  }
  return out;
}

describe('every help-number line is pinned to a shared source', () => {
  const inv = inventory();
  it('no component, page, toast or prompt writes its own 144 / 143 / 145 / 147 line, or "emergency services", 999 or 112', () => {
    const strays = [...inv].filter(([f]) => !SOURCES.includes(f));
    expect(strays).toEqual([]);
  });
  it('the shared sources hold exactly these lines (update the inventory doc with any change)', () => {
    const snap = Object.fromEntries(SOURCES.map(f => [f, [...(inv.get(f) ?? [])].sort()]));
    expect(snap).toMatchInlineSnapshot(`
      {
        "api/_lib/help-lines.ts": [
          "'Call 144 straight away with chest pain, sudden difficulty breathing, a fit (seizure), heavy bleeding (soaking a pad soon after putting it on), or if you faint and do not come round within a minute, faint with chest pain, a racing heartbeat, bleeding or tummy pain, or are hurt in the fall. After any other faint, call the maternity unit.';",
          "'Chest pain, sudden difficulty breathing, a fit (seizure), fainting, or feeling faint or dizzy with bleeding: call 144 now.';",
          "'Heavy bleeding (soaking a pad in an hour, or clots the size of an egg or bigger): call your doctor or 144 now. If you feel faint or dizzy, call 144.';",
          "'Heavy bleeding, fever, a painful swollen leg or a severe headache: call your doctor or 144 now, any day of the week.';",
          "'If you have hurt yourself or taken an overdose, if you have a plan, or if you might act on these thoughts or feel unsafe now, call 144.';",
          "'name 147 (Pro Juventute, for children and young people: free and confidential, by phone any time; also WhatsApp, e-mail or chat at 147.ch) and 144 in an emergency';",
          "\`Her age is not known: wherever you name 143, also name 147 (\${EMERGENCY_PAGE_147.name}, \${EMERGENCY_PAGE_147.when.charAt(0).toLowerCase()}\${EMERGENCY_PAGE_147.when.slice(1)}).\`;",
          "\`In an emergency in Switzerland the number is 144. For a poisoning or a medicine overdose (also a child who swallowed something), Tox Info Suisse is 145, day and night. If she describes chest pain, sudden difficulty breathing, a fit (seizure), fainting with chest pain, breathlessness, bleeding or pain, or not coming round quickly, heavy bleeding with feeling faint or dizzy, sudden severe tummy pain when she could be pregnant, or that she has hurt herself or taken an overdose, has a plan, or might act on thoughts of harming herself or her baby, start the answer by telling her to call 144 now. If she mentions thoughts of harming herself or her baby, say clearly that it is a reason to talk to someone now and she will not be judged: Die Dargebotene Hand on \${LINE_143_TEXT}, and her doctor or midwife today (if she cannot reach them today, a hospital emergency department); 144 if she has hurt herself or taken an overdose, has a plan, or might act on these thoughts or feels unsafe. For a young user, name 147 instead of 143, with the same 144 rule. When you tell her to see a doctor today, add that if she cannot reach them, she should go to a hospital emergency department. Never tell her to wait and see for any of these.\`;",
          "export const BP_CRISIS_144 = 'With chest pain, breathlessness or vision changes, call 144.';",
          "export const HELP_FAQ_URGENT = "If something seems urgent, don't wait for the AI. Contact your doctor, or call 144 in an emergency.";",
          "export const LINE_143_TEXT = '143, day and night (in English: 0800 143 000, 6–11 pm)';",
          "export const PERIOD_PAIN_144 = \`Call 144 if \${FAINT_WHILE_BLEEDING}.\`;",
          "export const PERIOD_PAIN_PREGNANT_144 = 'If you could be pregnant, call 144 straight away with sudden, severe tummy pain.';",
          "export const PREGNANCY_EARLY_144_LINE = 'Call 144 straight away with chest pain, sudden difficulty breathing or a fit (seizure).';",
          "ivfEmergency: 'You logged an emergency sign: if it is still happening, call 144 now',",
          "postpartumChest: 'Chest pain or breathing logged: call 144 now',",
          "postpartumDoctorNow: 'Warning sign logged: call your doctor now (144 if danger)',",
          "postpartumHeavyBleeding: 'Heavy bleeding logged: call your doctor or 144 now',",
          "postpartumNow: 'You logged a warning sign: call your doctor or 144 now',",
          "postpartumSelfHarm: 'Self-harm thoughts logged: call 143 now, your doctor today',",
          "{ number: '0800 143 000', tel: '+41800143000', name: 'Die Dargebotene Hand in English', when: '6–11 pm' },",
          "{ number: '143', tel: '143', name: 'Die Dargebotene Hand', when: 'Someone to talk to, day and night' },",
          "{ number: '144', tel: '144', name: 'Ambulance', when: 'Medical emergency, day and night' },",
          "{ number: '145', tel: '145', name: 'Tox Info Suisse', when: 'Poisoning or a medicine overdose, day and night' },",
          "{ number: '147', tel: '147', name: 'Pro Juventute', when: 'For children and young people: free and confidential, any time' };",
        ],
        "src/components/HelpNumbers.tsx": [],
        "src/lib/earlyPregnancyFlags.ts": [
          "'Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint, if you feel very dizzy or faint with tummy pain or bleeding, or if you are bleeding heavily (soaking a pad soon after putting it on) or bleeding with shoulder pain.';",
          "'Call 144 straight away with sudden, severe tummy pain or tummy pain that gets worse, if you faint, if you feel very dizzy or faint with tummy pain or bleeding, or if you could be pregnant and are bleeding heavily (soaking a pad soon after putting it on) or bleeding with shoulder pain.';",
        ],
        "src/lib/firstPeriods.ts": [
          "'147 (Pro Juventute) is for children and young people: free and confidential, by phone any time, or by WhatsApp, e-mail or chat (147.ch). The call does not show on the phone bill.',",
          "'Feeling down, worried or not like yourself most days, or worried about food, your weight or your body? You are not alone, and it is not your fault. Talk to someone you trust, your doctor, or 147.',",
          "'If you think about hurting yourself, tell an adult you trust or call 147 now. If you have hurt yourself or taken too many pills or medicines, if you have a plan, or if you are in danger right now, call 144.',",
          "export const FIRST_PERIODS_144_BUTTON = 'Emergency 144';",
          "export const FIRST_PERIODS_144_HEADING = 'Call 144 now if:';",
          "export const FIRST_PERIODS_144_REMINDER = 'If any 144 sign is there, call 144.';",
        ],
        "src/lib/ivfRedFlags.ts": [
          "'Call 144 straight away if you are short of breath or find breathing hard, have chest pain, faint or feel very dizzy, have sudden severe tummy pain, bleed heavily (soaking a pad soon after putting it on), or have a painful, swollen calf or leg.';",
          "'Mild bloating and cramping are common. If your tummy swells or hurts more and more, you vomit or pass much less urine, call your clinic now. Short of breath, chest pain or a painful swollen leg: call 144 (see "Warning signs" on your IVF page).';",
          "export const IVF_144_SIGNS_HEADING = 'Signs to call 144 for';",
        ],
        "src/lib/postpartumRecovery.ts": [
          "\`A sudden change in how you think or feel, confusion, seeing or hearing things that are not there, feeling unusually high, excited or overactive, or not sleeping at all: get help now: call your doctor straight away and ask to be seen today. \${NO_REACH_DOCTOR} If you or your baby may be in danger, call 144.\`;",
          "\`A sudden change in how you think or feel: call your doctor straight away (144 if anyone may be in danger). \${NO_REACH_DOCTOR}\`;",
          "export const DOCTOR_NOW_MESSAGE = \`Call your doctor now for a same-day assessment; 144 if anyone may be in danger. \${NO_REACH_DOCTOR}\`;",
          "export const URGENT_MESSAGE = 'Call your doctor or 144 now.';",
        ],
      }
    `);
  });
  it('the chat prompt takes its emergency numbers from the shared source', () => {
    const p = readFileSync(join(root, 'api/_lib/research/chat-prompt.ts'), 'utf8');
    expect(p).toMatch(/\$\{CHAT_EMERGENCY_RULE\}/);
    expect(p).toMatch(/\$\{CHAT_YOUNG_HELP\}/);
  });
});
