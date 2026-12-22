// Everything the Ask AI handler (api/ai-doctor-chat.ts) puts in front of
// the model besides the conversation itself: her profile line, the
// question-aware records block, visits, doctor notes, app logs and the
// small "personal context" the page sends. Pure functions over rows the
// handler has already loaded, so the prompt test harness
// (ask-ai-prompt.test.ts) assembles exactly the prompt the chat sends,
// without a database or a model call.

import { buildLifeContext } from './life-context.js';
import { buildProfileContext } from './profile-context.js';
import { selectPersonalContext, type DocRow, type LabRow, type PersonalSelection } from './personal-retrieval.js';
import { buildChatSystemPrompt } from './research/chat-prompt.js';
import { FOLLOWUPS_PROMPT } from './chat-followups.js';

type Row = Record<string, unknown>;

/**
 * Stages in which a cycle phase from old period rows is wrong, not just
 * unhelpful: pregnant or after birth (rows from before the pregnancy read
 * as "late-luteal, next period in 5 days" at week 31, seen live
 * 2026-11-27), before a first period, and after menopause. The page
 * suppresses it too; the server is the gate, because the page decides
 * before her profile has loaded.
 */
export const STAGES_WITHOUT_CYCLE_PHASE = new Set(['pregnancy', 'postpartum', 'pre-menstrual', 'post-menopause']);

/**
 * "Late" and "no period logged" cycle lines (src/lib/cycle-phase.ts) only
 * reach the model in the stages where a monthly period is expected. In
 * perimenopause / menopause, with contraception (a hormonal IUD can stop
 * periods) or in IVF a missing period is no news, and an unknown stage
 * gets none either. A "no period logged" line older than 90 days is
 * dropped everywhere (QA 2026-12-21, medical review).
 */
// Aliases are mapped first (chatLifeStage).
export const STAGES_WITH_LATE_PERIOD = new Set(['menstrual-cycle', 'conception']);
const LATE_LINE = /has not been logged yet|^No period logged for/i;

/**
 * profiles.life_stage as the app's stage key (same map as
 * src/lib/lifeStage.ts knownLifeStage; chat-safety-prompt.test.ts keeps
 * the two equal), or '' when it is not a stage we know. Older rows hold
 * aliases ("premenstrual", "pregnant", "postmenopause"): passed raw, the
 * young-user rule (it reads "Life stage: pre-menstrual") did not apply to
 * a child before her first period, and the stage gates above let a cycle
 * phase through in pregnancy and after menopause.
 */
export const CHAT_STAGES = [
  'pre-menstrual', 'menstrual-cycle', 'contraception', 'conception', 'ivf',
  'pregnancy', 'postpartum', 'menopause', 'post-menopause',
] as const;
export const CHAT_STAGE_ALIASES: Record<string, (typeof CHAT_STAGES)[number]> = {
  pregnant: 'pregnancy',
  'trying-to-conceive': 'conception',
  ttc: 'conception',
  'regular-cycle': 'menstrual-cycle',
  menstrual: 'menstrual-cycle',
  cycle: 'menstrual-cycle',
  premenstrual: 'pre-menstrual',
  perimenopause: 'menopause',
  'peri-menopause': 'menopause',
  postmenopause: 'post-menopause',
  post_menopause: 'post-menopause',
};
export function chatLifeStage(raw: unknown): string {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if ((CHAT_STAGES as readonly string[]).includes(v)) return v;
  return CHAT_STAGE_ALIASES[v] ?? '';
}

export function allowedCycleLine(line: string, stage: string): boolean {
  if (!LATE_LINE.test(line)) return true;
  if (!STAGES_WITH_LATE_PERIOD.has(chatLifeStage(stage))) return false;
  // 90 days since her last logged start, from either line: "No period
  // logged for N days" or the late line's "Cycle day N" (= N - 1 days).
  const stale = /^No period logged for (\d+) days/i.exec(line);
  if (stale && Number(stale[1]) >= 90) return false;
  const day = /^Cycle day (\d+)/i.exec(line);
  return !(day && Number(day[1]) - 1 >= 90);
}

/** Doctor notes are copied in full up to this many characters each. */
export const DOCTOR_NOTE_MAX_CHARS = 800;

/**
 * The page's small context block (age, AMH assessment, lab signals, days
 * and weeks since birth, cycle phase), validated field by field. Anything else in
 * the payload is dropped. Stage anchors only for the stage she is in now:
 * no cycle phase in the stages above, and weeks since birth only after
 * birth (the page keeps the birth date in the browser; a new pregnancy
 * would otherwise be told "postpartum week 60").
 */
/** Her age from the page payload, validated (the "Age:" line), or null. */
export function pageAge(personalContext: unknown): number | null {
  if (!personalContext || typeof personalContext !== 'object') return null;
  const a = (personalContext as Record<string, unknown>).age;
  return typeof a === 'number' && a > 0 && a < 130 ? Math.floor(a) : null;
}

export function buildPersonalContextBlock(personalContext: unknown, lifeStage: string | null | undefined): string {
  if (!personalContext || typeof personalContext !== 'object') return '';
  const pc = personalContext as Record<string, unknown>;
  const stage = typeof lifeStage === 'string' ? lifeStage : '';
  const lines: string[] = [];
  const age = pageAge(pc);
  if (age !== null) lines.push(`Age: ${age}`);
  const amhSummary = typeof pc.amhSummary === 'string' ? pc.amhSummary.slice(0, 400) : null;
  if (amhSummary) lines.push(`AMH context: ${amhSummary}`);
  const flags = typeof pc.flags === 'string' ? pc.flags.slice(0, 400) : null;
  if (flags) lines.push(`Lab signals: ${flags}`);
  const ppStage = stage === '' || stage === 'postpartum';
  // Exact days since birth when the page sends them; weeks alone (an
  // older page) give the range, never an invented exact day count (day 20
  // used to be sent as "14 days since birth", day 6 as "0 days").
  const postpartumDays = typeof pc.postpartumDays === 'number'
    && Number.isFinite(pc.postpartumDays)
    && pc.postpartumDays >= 0
    && pc.postpartumDays <= 104 * 7 + 6
    && ppStage
    ? Math.floor(pc.postpartumDays)
    : null;
  const postpartumWeeks = postpartumDays !== null
    ? Math.floor(postpartumDays / 7)
    : typeof pc.postpartumWeeks === 'number'
      && pc.postpartumWeeks >= 0
      && pc.postpartumWeeks <= 104
      && ppStage
      ? Math.floor(pc.postpartumWeeks)
      : null;
  if (postpartumWeeks !== null) {
    const days = postpartumDays !== null ? `${postpartumDays}` : `${postpartumWeeks * 7} to ${postpartumWeeks * 7 + 6}`;
    lines.push(`Postpartum week ${postpartumWeeks} (${days} days since birth)`);
  }
  const cyclePhase = typeof pc.cyclePhase === 'string'
    && postpartumWeeks === null
    && !STAGES_WITHOUT_CYCLE_PHASE.has(stage)
    && allowedCycleLine(pc.cyclePhase, stage)
    ? pc.cyclePhase.slice(0, 200)
    : null;
  if (cyclePhase) lines.push(`Cycle: ${cyclePhase}`);
  if (lines.length === 0) return '';
  return `\n## Personal context\n${lines.join('\n')}\n`;
}

const escRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Personal identifiers that records text can carry and no answer needs:
 * uploaded documents' summaries and file names often repeat the letter
 * head (her surname, an email, the Swiss AHV / social insurance number,
 * an IBAN). The model gets her first name from the profile line; these
 * are replaced in the records, the visits and the doctor notes before
 * they leave the server. Lab values, dates and units are left alone.
 */
export function redactRecordText(text: string, fullName: unknown): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    // AHV number 756.1234.5678.97 (dots, spaces or none).
    .replace(/\b756[.\s]?\d{4}[.\s]?\d{4}[.\s]?\d{2}\b/g, '[insurance number]')
    .replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, '[IBAN]');
  const parts = typeof fullName === 'string' ? fullName.trim().split(/\s+/).slice(1) : [];
  for (const p of parts) {
    const name = p.replace(/[^\p{L}'-]/gu, '');
    if (name.length < 3) continue;
    out = out.replace(new RegExp(`(^|[^\\p{L}])${escRe(name)}(?=$|[^\\p{L}])`, 'giu'), '$1[surname]');
  }
  return out;
}

export interface ChatContextInput {
  /** profiles row (full_name, life_stage, pregnancy_due_date, ivf_start_date, ivf_phase), or undefined. */
  profile: Row | undefined;
  personalRows: { labs: LabRow[]; docs: DocRow[] };
  upcomingApts: Row[];
  visibleNotes: Row[];
  lifeMeds: Row[];
  lifeEvents: Row[];
  lifeBirth: Row | null;
  lifeBabies: Row[];
  /** The page's personalContext payload, unvalidated. */
  personalContext: unknown;
  /** The conversation after applyChatLimits (newest last). */
  messages: Array<{ role: string; content: unknown }>;
  now: Date;
  clientToday?: unknown;
}

export interface ChatContext {
  medicalContext: string;
  personalSelection: PersonalSelection;
  /** Her newest message (what the sources are searched for), or null. */
  userTurnContent: string | null;
  /** Her message before that, for follow-ups that name no topic. */
  previousUserTurn: string | undefined;
  /** The records carry her age (the page's validated age). */
  ageKnown: boolean;
}

export function buildChatContext(input: ChatContextInput): ChatContext {
  const { profile, messages } = input;
  const lastMsg = messages[messages.length - 1];
  const userTurnContent = lastMsg?.role === 'user' && typeof lastMsg.content === 'string' ? lastMsg.content : null;
  const previousUserTurn = [...messages.slice(0, -1)].reverse()
    .find((m) => m?.role === 'user' && typeof m.content === 'string')?.content as string | undefined;

  let medicalContext = '';
  // Her stage as the app's key (aliases mapped, unknown text -> '').
  const stage = chatLifeStage(profile?.life_stage);
  // Stage anchors ("what week am I?") only for the stage she is in now.
  if (profile) medicalContext += buildProfileContext({ ...profile, life_stage: stage }, input.now, input.clientToday);

  // Question-aware personal records (see personal-retrieval.ts).
  const personalSelection = selectPersonalContext({
    question: userTurnContent,
    previousQuestion: previousUserTurn,
    labs: input.personalRows.labs,
    docs: input.personalRows.docs,
  });
  let records = personalSelection.block;

  if (input.upcomingApts.length > 0) {
    records += '\n## Upcoming Appointments\n';
    for (const a of input.upcomingApts) {
      const doctorLabel = [a.doctor_title, a.doctor_name].filter(Boolean).join(' ') || 'a doctor';
      const specialties = Array.isArray(a.doctor_specialties) ? a.doctor_specialties as string[] : [];
      const spec = specialties.length > 0 ? `, ${specialties[0]}` : '';
      records += `- ${new Date(String(a.scheduled_at)).toISOString()} with ${doctorLabel}${spec} — ${a.consultation_type || 'consultation'}${a.duration ? `, ${a.duration} min` : ''}\n`;
    }
  }

  if (input.visibleNotes.length > 0) {
    records += '\n## Doctor Notes (visible to patient)\n';
    for (const n of input.visibleNotes) {
      const doctorLabel = [n.doctor_title, n.doctor_name].filter(Boolean).join(' ') || 'A doctor';
      const created = new Date(String(n.created_at)).toISOString().slice(0, 10);
      const content = String(n.content || '');
      const body = content.length > DOCTOR_NOTE_MAX_CHARS ? `${content.slice(0, DOCTOR_NOTE_MAX_CHARS)}… (note shortened)` : content;
      records += `- ${created} — ${doctorLabel} (${n.note_type || 'note'}): ${n.title}\n  ${body.replace(/\n/g, '\n  ')}\n`;
    }
  }

  medicalContext += redactRecordText(records, profile?.full_name);

  medicalContext += buildLifeContext({
    now: input.now,
    medications: input.lifeMeds,
    events: input.lifeEvents,
    birth: input.lifeBirth,
    babies: input.lifeBabies,
  });

  medicalContext += buildPersonalContextBlock(input.personalContext, stage);

  return { medicalContext, personalSelection, userTurnContent, previousUserTurn, ageKnown: pageAge(input.personalContext) !== null };
}

/** The exact system prompt the chat sends: rules, records, sources, follow-up tail. */
export function assembleChatSystemPrompt(medicalContext: string, evidenceBlock: string, opts: { ageKnown?: boolean } = {}): string {
  return buildChatSystemPrompt(medicalContext, evidenceBlock, opts) + FOLLOWUPS_PROMPT;
}
