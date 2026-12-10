// Fast-failure state for document cards in Health Records (audit #20
// follow-up). When an analysis run fails, /api/analyze-document stores a short
// reason code; /api/docs/analysis-status returns it for her documents that are
// still without an analysis, so the card can say "Analysis failed · tap to
// retry" at once instead of "Analyzing…" until the 3-minute stalled state.

export type AnalysisFailureReason = 'unreadable' | 'busy' | 'limit' | 'error';

/** Document id -> why its last analysis failed. */
export type AnalysisFailures = Record<string, AnalysisFailureReason>;

// Short and plain; never the raw error. Shown under "Analysis failed".
const REASON_TEXT: Record<AnalysisFailureReason, string> = {
  unreadable: "The file couldn't be read.",
  busy: 'The service was busy.',
  limit: "Today's analysis limit was reached.",
  error: 'Something went wrong on our side.',
};

function isReason(v: unknown): v is AnalysisFailureReason {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(REASON_TEXT, v);
}

export function failureReasonText(reason: string | null | undefined): string {
  return isReason(reason) ? REASON_TEXT[reason] : REASON_TEXT.error;
}

/**
 * Her documents whose last analysis failed. Returns null when the status
 * could not be loaded (network or server error), so the caller keeps what it
 * showed before instead of wiping a known failure.
 */
export async function fetchAnalysisFailures(): Promise<AnalysisFailures | null> {
  try {
    const resp = await fetch('/api/docs/analysis-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!resp.ok) return null;
    const body = await resp.json().catch(() => null);
    if (!body || !Array.isArray(body.failures)) return null;
    const out: AnalysisFailures = {};
    for (const f of body.failures) {
      if (f && typeof f.documentId === 'string') {
        out[f.documentId] = isReason(f.reason) ? f.reason : 'error';
      }
    }
    return out;
  } catch {
    return null;
  }
}

/** The same map without one document: a retry starts from a clean card. */
export function withoutFailure(failures: AnalysisFailures, documentId: string): AnalysisFailures {
  if (!(documentId in failures)) return failures;
  const next = { ...failures };
  delete next[documentId];
  return next;
}
