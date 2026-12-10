import type { MouseEvent } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { failureReasonText } from '@/lib/analysisStatus';

// The analysis badge on a Health Records document card while the document
// has no analysis yet. Order matters: a retry she just tapped shows
// "Analyzing…" again; a stored failure shows at once with a plain reason; a
// run that never reported back becomes "stalled" after 3 minutes.
export function DocAnalysisStatus({
  failureReason,
  stalled,
  retrying,
  onRetry,
}: {
  failureReason: string | null;
  stalled: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const retry = (e: MouseEvent) => {
    e.stopPropagation();
    onRetry();
  };

  if (!retrying && failureReason) {
    return (
      <span className="inline-flex flex-col items-start" data-testid="analysis-status">
        <span
          className="inline-flex items-center gap-1 text-destructive font-medium cursor-pointer hover:underline"
          onClick={retry}
        >
          <AlertTriangle className="h-3 w-3" />
          Analysis failed · tap to retry
        </span>
        <span className="text-[10px] text-muted-foreground">{failureReasonText(failureReason)}</span>
      </span>
    );
  }

  if (!retrying && stalled) {
    return (
      <span
        className="inline-flex items-center gap-1 text-destructive font-medium cursor-pointer hover:underline"
        onClick={retry}
        data-testid="analysis-status"
      >
        <AlertTriangle className="h-3 w-3" />
        Analysis stalled · tap to retry
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-start" data-testid="analysis-status">
      <span className="inline-flex items-center gap-1 text-primary">
        <Loader2 className="h-3 w-3 animate-spin" />
        Analyzing…
      </span>
      <span className="text-[10px] text-muted-foreground">usually under 2 minutes</span>
    </span>
  );
}
