// What a server log line may say about an error.
//
// Server logs (Vercel) and Sentry breadcrumbs must never carry health data
// or secrets. Logging a raw error object can do both:
//  - a Postgres error's message and detail echo the offending VALUES
//    ('invalid input syntax for type numeric: "4,7"', 'Key (user_id,
//    signal_date)=(...) already exists'), so a lab value, a date or an id
//    lands in the log;
//  - a JSON.parse SyntaxError quotes the start of the text it failed on,
//    which for an AI analysis or a chat is her medical content;
//  - an error thrown by fetch may carry the URL, a signed upload URL included.
// errSummary keeps what is needed to debug (error name, SQLSTATE code,
// constraint / table / column names) and drops the rest. Messages of other
// errors are kept, cut to 160 characters, with emails, URLs and every
// number masked.

const PG_CODE = /^[0-9A-Z]{5}$/;
/** undefined_column, undefined_table, undefined_function */
const MISSING_NAME = new Set(['42703', '42P01', '42883']);

function field(err: object, key: string): string | undefined {
  const v = (err as Record<string, unknown>)[key];
  return typeof v === 'string' && v ? v.slice(0, 64) : undefined;
}

/** Log-safe text: emails, links, storage / API keys and every number (decimals and short ones too: a lab value) masked, cut to 160 characters. */
export function maskLogText(text: string): string {
  return text
    // Any scheme: a database driver error can quote its connection string.
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/\b(?:vercel_blob_rw_|sk-)[A-Za-z0-9_-]+/g, '[secret]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    // An HTTP status is kept ("HTTP 500", "request failed: 529"): it says what broke.
    .replace(/(\bHTTP |request failed: )[1-5]\d\d\b(?![.,]\d)|\d+(?:[.,]\d+)*/g, (m, status) => (status ? m : '[n]'))
    .slice(0, 160);
}
const mask = maskLogText;

/**
 * An Anthropic API error body, reduced to its error type
 * ("invalid_request_error", "overloaded_error"...). The message is dropped:
 * it can quote parts of the request.
 */
export function anthropicErrorType(body: string): string {
  try {
    const t = (JSON.parse(body) as { error?: { type?: unknown } })?.error?.type;
    return typeof t === 'string' && /^[a-z_]{1,64}$/.test(t) ? t : 'unknown';
  } catch {
    return 'unparsed';
  }
}

export function errSummary(err: unknown): string {
  if (err === null || err === undefined) return String(err);
  if (typeof err !== 'object') return typeof err === 'string' ? mask(err) : typeof err;
  const name = field(err, 'name') ?? 'Error';
  const code = field(err, 'code');
  if (code && PG_CODE.test(code)) {
    const parts = [name, `code=${code}`];
    for (const k of ['constraint', 'table', 'column', 'routine']) {
      const v = field(err, k);
      if (v) parts.push(`${k}=${v}`);
    }
    // A missing column / table / function is named only in the message. The
    // name comes from our own SQL, never from her values.
    if (MISSING_NAME.has(code)) {
      const missing = /\b(column|relation|function) "?([a-z_][a-z0-9_.]{0,63})"?/.exec(String((err as Record<string, unknown>).message ?? ''));
      if (missing) parts.push(`missing ${missing[1]}=${missing[2]}`);
    }
    return parts.join(' ');
  }
  // JSON.parse failures quote the text that failed to parse.
  if (name === 'SyntaxError') return 'SyntaxError';
  const raw = (err as Record<string, unknown>).message;
  const message = typeof raw === 'string' ? raw : undefined;
  return [name, code ? `code=${code}` : '', message ? mask(message) : ''].filter(Boolean).join(' ');
}
