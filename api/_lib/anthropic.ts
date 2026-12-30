// Shared Anthropic call with bounded exponential backoff on 5xx/429.
//
// Returns the successful Response. Throws on persistent failure or any
// 4xx-except-429. Mirrors the retry logic that's lived inside
// analyze-document.ts since session 13; now reused by summary/* and
// ai-doctor-chat so a single transient blip doesn't dump the whole
// request onto the user.
import { anthropicErrorType } from './log-safe.js';

// Current Sonnet for the background jobs (document analysis, summaries).
// Sonnet 4 (claude-sonnet-4-20250514) was retired on 2026-06-15.
export const SONNET_MODEL = 'claude-sonnet-5-5';

// Sonnet 5.5 rejects non-default temperature and thinks before answering
// by default. These jobs return one JSON/text answer, so thinking is
// switched off (between_tools = no reasoning pass without tools).
export const SONNET_NO_THINKING = { type: 'between_tools' } as const;

// The parts of a Messages API reply body the server reads.
export interface ClaudeReply {
  content?: Array<{ type?: string; text?: string }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
}

// First text block of a Messages API reply (a reply may start with a
// thinking block, so content[0] is not always the text).
export function replyText(data: ClaudeReply): string | undefined {
  return data.content?.find(b => b.type === 'text')?.text;
}

export async function callAnthropicWithRetry(apiKey: string, body: unknown): Promise<Response> {
  const delays = [250, 1000, 4000];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (resp.ok) return resp;
    const status = resp.status;
    const transient = status >= 500 || status === 429;
    const errText = await resp.text().catch(() => '');
    // Status and error type only: the body's message can quote the request.
    console.error(`Anthropic error (attempt ${attempt + 1}):`, status, anthropicErrorType(errText));
    lastErr = new Error(`AI request failed: ${status}`);
    if (!transient || attempt === delays.length) throw lastErr;
    await new Promise(r => setTimeout(r, delays[attempt]));
  }
  throw lastErr ?? new Error('AI request failed');
}
