import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthUser } from './_lib/auth.js';
import { checkAndConsume } from './_lib/ratelimit.js';
import { withSentry } from './_lib/sentry.js';
import { withMaintenance } from './_lib/maintenance.js';
import { applyChatLimits } from './_lib/chat-limits.js';
import { parseConversationId, persistChatTurn } from './_lib/chatConversation.js';
import { fetchPersonalRows } from './_lib/personal-retrieval.js';
import { assembleChatSystemPrompt, buildChatContext } from './_lib/chat-context.js';
import { MODEL_HANDSHAKE_TIMEOUT_MS, isTimeoutError, streamErrorEvent, upstreamFailure, type UpstreamFailure } from './_lib/chat-errors.js';
import { SOURCES_FOOTER_MARK, formatSourcesFooter, stripUnknownCitations } from './_lib/research/library.js';
import { selectChatEvidenceForTurn } from './_lib/research/chat-prompt.js';
import { checkCitations, evidenceTexts } from './_lib/research/citation-check.js';
import { freshFollowUps, parseFollowUps, visibleWhileStreaming } from './_lib/chat-followups.js';
import { recordsUsedInAnswer } from './_lib/record-citations.js';
import { anthropicErrorType, errSummary } from './_lib/log-safe.js';

export const config = {
  maxDuration: 60,
};

// Must match the model picker in src/pages/AIDoctorChat.tsx.
// Haiku 4.5 (claude-haiku-4-5-20251001) was replaced by Haiku 5.5.
const DEFAULT_MODEL = 'claude-haiku-5-5';
const ALLOWED_MODELS = [
  DEFAULT_MODEL,
  'claude-sonnet-5-5',
  'claude-opus-5-5',
];

async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  const rate = await checkAndConsume('ai-doctor-chat', user.id, 150);
  if (!rate.ok) {
    return res.status(429).json({
      error: `You've reached today's chat limit (${rate.limit}). Try again in ${Math.ceil(rate.retryInSec / 60)} minutes.`,
      retryInSec: rate.retryInSec,
    });
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY not configured');

  const { messages: rawMessages, model: requestedModel, personalContext, conversationId: rawConversationId, today: clientToday } = req.body || {};
  // Groups this turn with the rest of its chat in "Past chats". Only a
  // well-formed UUID is kept; the rows are still owned by user.id.
  const conversationId = parseConversationId(rawConversationId);
  // Caps the history size and the new message's length (see chat-limits.ts).
  const limited = applyChatLimits(rawMessages);
  if (!limited.ok) return res.status(limited.status).json({ error: limited.error });
  const messages = limited.messages;
  const model = ALLOWED_MODELS.includes(requestedModel) ? requestedModel : DEFAULT_MODEL;

  const sql = neon(process.env.DATABASE_URL!);

  // Her documents and extracted values, read in full (paged, capped) and
  // filtered per question below; see api/_lib/personal-retrieval.ts.
  const [personalRows, profileRow, upcomingApts, visibleNotes, lifeMeds, lifeEvents, lifeBirth, lifeBabies] = await Promise.all([
    fetchPersonalRows(sql, user.id),
    sql.query(
      `SELECT full_name, life_stage, pregnancy_due_date, ivf_start_date, ivf_phase
         FROM profiles WHERE id = $1`,
      [user.id]
    ),
    sql.query(
      `SELECT a.scheduled_at, a.consultation_type, a.duration,
              p.full_name AS doctor_name, p.title AS doctor_title, p.specialties AS doctor_specialties
         FROM appointments a
         LEFT JOIN doctor_profiles p ON p.user_id = a.doctor_id
        WHERE a.patient_id = $1
          AND a.scheduled_at >= NOW()
          AND COALESCE(a.status, 'scheduled') <> 'cancelled'
        ORDER BY a.scheduled_at ASC
        LIMIT 5`,
      [user.id]
    ),
    sql.query(
      `SELECT n.title, n.content, n.note_type, n.created_at,
              p.full_name AS doctor_name, p.title AS doctor_title
         FROM doctor_notes n
         LEFT JOIN doctor_profiles p ON p.user_id = n.doctor_id
        WHERE n.patient_id = $1 AND n.is_visible_to_patient = TRUE
        ORDER BY n.created_at DESC
        LIMIT 5`,
      [user.id]
    ),
    // Life-cycle logs (medicines, birth record, baby tracker, pregnancy
    // self-monitoring). Best-effort: a failure here must not break chat.
    sql.query(`SELECT id, name, dose, reminder_times FROM medications WHERE user_id = $1 AND active = TRUE ORDER BY created_at LIMIT 15`, [user.id]).catch(() => []),
    sql.query(`SELECT kind, baby_id, occurred_at, ended_at, data FROM life_events
                WHERE user_id = $1 AND occurred_at >= NOW() - INTERVAL '7 days'
                ORDER BY occurred_at DESC LIMIT 600`, [user.id]).catch(() => []),
    sql.query(`SELECT * FROM birth_records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [user.id]).catch(() => []),
    sql.query(`SELECT id, name, birth_date FROM babies WHERE user_id = $1 ORDER BY created_at LIMIT 3`, [user.id]).catch(() => []),
  ]);

  const profile = profileRow[0];
  type Row = Record<string, unknown>;

  // Profile line, question-aware records, visits, doctor notes, app logs
  // and the page's personal context (see api/_lib/chat-context.ts; the
  // prompt harness ask-ai-prompt.test.ts builds the same block offline).
  // userTurnContent is captured now but persisted only with a reply: a
  // stream that fails before any text must not leave an orphan question.
  const { medicalContext, personalSelection, userTurnContent, previousUserTurn, ageKnown } = buildChatContext({
    profile,
    personalRows,
    upcomingApts: upcomingApts as Row[],
    visibleNotes: visibleNotes as Row[],
    lifeMeds: lifeMeds as Row[],
    lifeEvents: lifeEvents as Row[],
    lifeBirth: ((lifeBirth as Row[])[0] ?? null),
    lifeBabies: lifeBabies as Row[],
    personalContext,
    messages,
    now: new Date(),
    clientToday,
  });

  // Research library: the 0-6 best-matching guideline/review summaries
  // for this question and life stage, given to the model as numbered
  // sources, plus the best open-access full-text passages under the same
  // [n]. Hybrid keyword + semantic search; the question is embedded on
  // this server (never sent to a third party) and the search falls back
  // to keywords only if the model is unavailable or slower than ~3 s.
  // Never allowed to break the chat.
  // A follow-up that finds nothing on its own is searched together with
  // the question before it (see selectChatEvidenceForTurn).
  const { chatSources, researchItems, passages, block: evidenceBlock } = await selectChatEvidenceForTurn(userTurnContent, previousUserTurn, profile?.life_stage);
  // Follow-up chips come from a short tail block in the same reply (see
  // api/_lib/chat-followups.ts); it is stripped before the citation check.
  const systemPrompt = assembleChatSystemPrompt(medicalContext, evidenceBlock, { ageKnown });

  const anthropicMessages = messages.map((m: { role: string; content: string }) => ({
    role: m.role === 'system' ? 'user' : m.role,
    content: typeof m.content === 'string' ? m.content.split(SOURCES_FOOTER_MARK)[0] : m.content, // drop stored Sources footers
  }));

  // Retry the initial connection on transient 5xx — the stream itself
  // can't be safely resumed once it's started, but a single failed
  // handshake shouldn't dump the user back to a generic error.
  // 429 / 402 short-circuit so the client surfaces the right code.
  const requestBody = {
    model,
    max_tokens: model.includes('haiku') ? 2000 : 4000,
    // Haiku 4.5 answered without a thinking pass; Haiku 5.5 thinks by
    // default, so switch it off to keep the fast replies (and the 2000
    // token cap) as they were. Sonnet/Opus keep their defaults.
    ...(model.includes('haiku') ? { thinking: { type: 'disabled' as const } } : {}),
    system: systemPrompt,
    messages: anthropicMessages,
    stream: true,
  };
  // A handshake slower than MODEL_HANDSHAKE_TIMEOUT_MS is a timeout (504,
  // not retried: the function has 60 s in all); the page shows "took too
  // long" with Try again. Errors go out in the page's words (chat-errors.ts).
  const initialDelays = [250, 1000];
  let aiResponse: Response | null = null;
  let failure: UpstreamFailure | null = null;
  for (let attempt = 0; attempt <= initialDelays.length; attempt++) {
    // Only the handshake is timed: the timer is cleared once headers
    // arrive, so a long answer can keep streaming.
    const handshake = new AbortController();
    const timer = setTimeout(() => handshake.abort(), MODEL_HANDSHAKE_TIMEOUT_MS);
    try {
      aiResponse = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: handshake.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      aiResponse = null;
      if (isTimeoutError(err)) { failure = 'timeout'; break; }
      failure = 'network';
      if (attempt < initialDelays.length) {
        await new Promise(r => setTimeout(r, initialDelays[attempt]));
        continue;
      }
      break;
    }
    clearTimeout(timer);
    failure = null;
    if (aiResponse.ok) break;
    if (aiResponse.status >= 500 && attempt < initialDelays.length) {
      console.warn(`Anthropic ${aiResponse.status} on chat handshake (attempt ${attempt + 1}); retrying`);
      await new Promise(r => setTimeout(r, initialDelays[attempt]));
      continue;
    }
    break;
  }

  if (!aiResponse || !aiResponse.ok) {
    const why: UpstreamFailure = failure ?? aiResponse?.status ?? 'network';
    if (aiResponse) console.error('Anthropic error:', aiResponse.status, anthropicErrorType(await aiResponse.text().catch(() => '')));
    else console.error('Anthropic handshake failed:', why);
    const { status, error } = upstreamFailure(why);
    return res.status(status).json({ error });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  // Numbered sources first, so the page can link [n] while text streams.
  if (chatSources.length > 0) res.write(`data: ${JSON.stringify({ sources: chatSources })}\n\n`);

  const reader = aiResponse.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let assistantText = '';
  // How much of the visible text (the reply minus its follow-up tail) the
  // page has been sent: the tail is never streamed.
  let sentChars = 0;
  // Set when the answer broke off (an error event from the model API, or
  // the connection to it dropped): the page gets an error event instead of
  // the end of the answer, and the half answer is not saved, so Try again
  // does not leave a cut-off reply in Past chats.
  let interrupted = false;

  try {
    while (!interrupted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const jsonStr = line.slice(6).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const event = JSON.parse(jsonStr);
          if (event.type === 'error') {
            console.error('Anthropic stream error:', event.error?.type ?? 'unknown');
            interrupted = true;
            break;
          }
          if (event.type === 'content_block_delta' && event.delta?.text) {
            assistantText += event.delta.text;
            const visible = visibleWhileStreaming(assistantText);
            if (visible.length > sentChars) {
              const text = visible.slice(sentChars);
              sentChars = visible.length;
              const openaiChunk = { choices: [{ delta: { content: text } }] };
              res.write(`data: ${JSON.stringify(openaiChunk)}\n\n`);
            }
          }
        } catch {
          // skip unparseable lines
        }
      }
    }
  } catch (err) {
    console.error('Anthropic stream dropped:', errSummary(err));
    interrupted = true;
  } finally {
    // Persist the pair together. If the stream yielded no assistant
    // text (or broke off) we also skip the user message — keeps chat
    // history internally consistent instead of half-logged conversations.
    if (interrupted) {
      try { res.write(streamErrorEvent()); } catch { /* client gone */ }
    } else if (assistantText) {
      // The follow-up tail goes first, so the citation check and the saved
      // reply see only the answer (a missing or broken tail = no chips).
      const parsed = parseFollowUps(assistantText);
      const answerText = parsed.text;
      // A chip that re-asks one of her questions in this chat is dropped.
      const followUps = freshFollowUps(parsed.followUps,
        messages.filter((m) => m.role === 'user').map((m) => m.content));
      // Drop any [n] that is not one of the sources we gave the model, so
      // the saved reply never points at a source that does not exist.
      // Then drop any [n] whose sentence names a medicine, a number or an
      // effect direction that source n does not support (deterministic,
      // no model call; see api/_lib/research/citation-check.ts).
      let cleanText = stripUnknownCitations(answerText, chatSources.map((s) => s.n));
      try {
        const checked = checkCitations(cleanText, evidenceTexts(researchItems, passages), {
          exemptText: `${medicalContext}\n${userTurnContent ?? ''}`,
        });
        if (checked.removed.length) {
          // Counts per issue only: the flagged token is a drug name or a
          // number from her answer, so it is not logged.
          const byIssue: Record<string, number> = {};
          for (const r of checked.removed) byIssue[r.issue] = (byIssue[r.issue] ?? 0) + 1;
          console.warn('citation-check removed', checked.removed.length, JSON.stringify(byIssue));
        }
        cleanText = checked.text;
      } catch (err) {
        console.error('citation-check failed:', errSummary(err));
      }
      // The page showed the raw stream: hand it the text that is saved.
      if (cleanText !== assistantText) {
        try {
          res.write(`data: ${JSON.stringify({ replace: cleanText })}\n\n`);
        } catch { /* client gone; the saved reply is still the clean one */ }
      }
      const storedText = cleanText + formatSourcesFooter(chatSources, cleanText);
      let messageId: string | null = null;
      try {
        messageId = await persistChatTurn(sql, {
          userId: user.id,
          conversationId,
          userText: userTurnContent,
          assistantText: storedText,
          model,
        });
      } catch (err) {
        console.error('Chat persistence error:', errSummary(err));
      }
      // Structured extras for the page, never in the prose: follow-up
      // chips, the records of hers the answer used (row ids + labels, no
      // values) and the stored reply's id for the 👍/👎 feedback.
      try {
        const records = recordsUsedInAnswer(cleanText, personalSelection.candidates);
        res.write(`data: ${JSON.stringify({ meta: { followUps, records, messageId } })}\n\n`);
      } catch (err) {
        console.error('chat meta failed:', errSummary(err));
      }
    }
    res.write('data: [DONE]\n\n');
    res.end();
  }
}

export default withMaintenance('ai-doctor-chat', withSentry(handler));
