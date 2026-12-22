// QA 2026-12-22, first periods: the rules and texts behind each fix
// (docs/qa-2026-12-22-first-periods.md).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GUIDES } from './stageGuides';
import { buildChatSystemPrompt } from '../../api/_lib/research/chat-prompt';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const guide = GUIDES.find(g => g.id === 'first-periods-normal')!;

describe('#8 first-periods guide: see-a-doctor list (ACOG CO 651 Box 3, Paediatrica 2017)', () => {
  it('90 days between periods needs a check even once, also while cycles are irregular', () => {
    expect(guide.seeDoctor).toMatch(/more than 3 months \(90 days\) between two periods, even once/);
    expect(guide.seeDoctor).not.toMatch(/after they had started coming regularly/);
  });
  it('adds cycles under 21 or over 45 days, 3 years after breast growth and bleeding-disorder signs', () => {
    expect(guide.seeDoctor).toMatch(/more often than every 21 days or more than 45 days apart/);
    expect(guide.seeDoctor).toMatch(/3 years after your breasts started to grow/);
    expect(guide.seeDoctor).toMatch(/bruise or bleed easily, or someone in your family has a bleeding disorder/);
  });
});

describe('#9 painkillers for under-16s (NHS, ACOG CO 760)', () => {
  const t = JSON.stringify(guide.sections);
  it('no aspirin under 16', () => {
    expect(t).toMatch(/Do not take aspirin \(acetylsalicylic acid, ASS\) if you are under 16/);
  });
  it('dose from the pack for age and weight, no doubling up on the same ingredient', () => {
    expect(t).toMatch(/dose on the pack for your age \(and weight, if the pack says so\)/);
    expect(t).toMatch(/Do not take two medicines with the same ingredient at once/);
  });
  it('ibuprofen started early and with food', () => {
    expect(t).toMatch(/Ibuprofen works best started early, when your period starts, and taken with food/);
  });
});

describe('#10 Ask AI: rules for young users', () => {
  const p = buildChatSystemPrompt('Patient: A, Life stage: pre-menstrual\n', '');
  it('plain words, trusted adults, no assumption of sex, 147 and 144, no aspirin under 16', () => {
    expect(p).toMatch(/Life stage: pre-menstrual" \(before a first period\) or an Age under 18/);
    expect(p).toMatch(/Never assume she is sexually active/);
    expect(p).toMatch(/147 \(Pro Juventute, for children and young people/);
    expect(p).toMatch(/not take aspirin \(acetylsalicylic acid\) under 16/);
  });
});

describe('#11 find a doctor and medicine quick-adds before a first period', () => {
  it('Find a doctor ranks paediatric and adolescent doctors, not fertility ("reproductive")', () => {
    const s = read('src/pages/FindDoctor.tsx');
    const block = s.slice(s.indexOf("case 'pre-menstrual':"), s.indexOf("case 'contraception':"));
    expect(block).toMatch(/PRE_MENSTRUAL_DOCTOR_KEYWORDS/);
    expect(block).not.toMatch(/'reproductive'/);
    expect(PRE_MENSTRUAL_DOCTOR_KEYWORDS).toEqual(expect.arrayContaining(['paediatr', 'adolescent']));
  });
  it('the medicine log offers no iron quick-add to a child', () => {
    const s = read('src/components/dashboard/MedicineLog.tsx');
    expect(s).toMatch(/'pre-menstrual': \['Painkiller'\]/);
  });
});

// Medical review of e54b08d5 (PASS WITH FIXES).
import { PRE_MENSTRUAL_DOCTOR_KEYWORDS, matchesStageKeywords } from './doctorStageKeywords';

describe('#14 review: guide painkiller and see-doctor wording', () => {
  const t = JSON.stringify(guide.sections);
  it('leads with "Ask a parent", stops at a pack not for her age, names ASS', () => {
    expect(t).toMatch(/Ask a parent before you take a medicine\./);
    expect(t).toMatch(/If the pack says it is not for your age, do not take it; ask a pharmacist\./);
    expect(t).toMatch(/aspirin \(acetylsalicylic acid, ASS\)/);
  });
  it('no ibuprofen when being sick, with diarrhoea or asthma made worse', () => {
    expect(t).toMatch(/Do not take ibuprofen if you are being sick or have diarrhoea, or if it has made your asthma worse before/);
  });
  it('see-doctor list has "regular and then very irregular"', () => {
    expect(guide.seeDoctor).toMatch(/your periods were regular and then become very irregular/);
  });
});

describe('#15 review: Ask AI 147 channels and no dose exception for young users', () => {
  const p = buildChatSystemPrompt('Patient: A, Life stage: pre-menstrual\n', '');
  it('phone any time; WhatsApp, e-mail or chat', () => {
    expect(p).toMatch(/by phone any time; also WhatsApp, e-mail or chat at 147\.ch/);
  });
  it('the standard-dose exception does not apply', () => {
    expect(p).toMatch(/For young users the standard-dose exception in the dose rule does not apply: never state a dose/);
  });
});

describe('#16 review: Find a doctor keywords before a first period', () => {
  const m = (spec: string[], bio = '') => matchesStageKeywords(PRE_MENSTRUAL_DOCTOR_KEYWORDS, spec, bio);
  it('a "Kinderwunsch" (fertility) doctor is not recommended', () => {
    expect(m(['Reproduktionsmedizin'], 'Spezialisiert auf Kinderwunsch und IVF')).toBe(false);
  });
  it('paediatricians, adolescent gynaecology and gynaecologists are', () => {
    expect(m(['Kinderärztin'])).toBe(true);
    expect(m(['Pädiatrie'])).toBe(true);
    expect(m(['Pédiatrie'])).toBe(true);
    expect(m(['Pediatrics'])).toBe(true);
    expect(m([], 'Kinder- und Jugendgynäkologie')).toBe(true);
    expect(m(['Gynäkologie'])).toBe(true);
  });
});
