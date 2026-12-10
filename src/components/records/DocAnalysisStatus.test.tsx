import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { DocAnalysisStatus } from './DocAnalysisStatus';
import {
  fetchAnalysisFailures, failureReasonText, withoutFailure, type AnalysisFailures,
} from '@/lib/analysisStatus';

describe('DocAnalysisStatus (Health Records document card)', () => {
  it('while waiting: "Analyzing…" with "usually under 2 minutes" underneath', () => {
    render(<DocAnalysisStatus failureReason={null} stalled={false} retrying={false} onRetry={() => {}} />);
    expect(screen.getByText('Analyzing…')).toBeInTheDocument();
    expect(screen.getByText('usually under 2 minutes')).toBeInTheDocument();
  });

  it('a stored failure shows at once, before the 3-minute stalled state, with a plain reason', () => {
    render(<DocAnalysisStatus failureReason="unreadable" stalled={false} retrying={false} onRetry={() => {}} />);
    expect(screen.getByText('Analysis failed · tap to retry')).toBeInTheDocument();
    expect(screen.getByText("The file couldn't be read.")).toBeInTheDocument();
    expect(screen.queryByText('Analyzing…')).not.toBeInTheDocument();
    expect(screen.queryByText(/stalled/)).not.toBeInTheDocument();
  });

  it('a busy service and an unknown reason get plain words, never raw text', () => {
    const { rerender } = render(<DocAnalysisStatus failureReason="busy" stalled={false} retrying={false} onRetry={() => {}} />);
    expect(screen.getByText('The service was busy.')).toBeInTheDocument();
    rerender(<DocAnalysisStatus failureReason="TypeError: boom" stalled={false} retrying={false} onRetry={() => {}} />);
    expect(screen.getByText('Something went wrong on our side.')).toBeInTheDocument();
    expect(screen.queryByText(/TypeError/)).not.toBeInTheDocument();
  });

  it('no stored failure after 3 minutes still reads "stalled"', () => {
    render(<DocAnalysisStatus failureReason={null} stalled retrying={false} onRetry={() => {}} />);
    expect(screen.getByText('Analysis stalled · tap to retry')).toBeInTheDocument();
  });

  it('tapping retry clears the failure state: the card goes back to "Analyzing…"', () => {
    // Mirrors MedicalHistory.reanalyzeOne: drop the doc's failure, mark it retrying.
    const onRetry = vi.fn();
    function Card() {
      const [failures, setFailures] = useState<AnalysisFailures>({ d1: 'busy' });
      const [retrying, setRetrying] = useState(false);
      return (
        <div onClick={() => { throw new Error('the card must not toggle open'); }}>
          <DocAnalysisStatus
            failureReason={failures.d1 ?? null}
            stalled={false}
            retrying={retrying}
            onRetry={() => { onRetry(); setFailures(prev => withoutFailure(prev, 'd1')); setRetrying(true); }}
          />
        </div>
      );
    }
    render(<Card />);
    fireEvent.click(screen.getByText('Analysis failed · tap to retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Analysis failed · tap to retry')).not.toBeInTheDocument();
    expect(screen.queryByText('The service was busy.')).not.toBeInTheDocument();
    expect(screen.getByText('Analyzing…')).toBeInTheDocument();
  });

  it('retry is a real button (keyboard-reachable), for both failed and stalled', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<DocAnalysisStatus failureReason="busy" stalled={false} retrying={false} onRetry={onRetry} />);
    const failed = screen.getByRole('button', { name: 'Analysis failed · tap to retry' });
    expect(failed).toHaveAttribute('type', 'button');
    fireEvent.click(failed);
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<DocAnalysisStatus failureReason={null} stalled retrying={false} onRetry={onRetry} />);
    expect(screen.getByRole('button', { name: 'Analysis stalled · tap to retry' })).toBeInTheDocument();
  });

  it('while a retry runs, an old failure or stalled state is not shown', () => {
    render(<DocAnalysisStatus failureReason="unreadable" stalled retrying onRetry={() => {}} />);
    expect(screen.getByText('Analyzing…')).toBeInTheDocument();
    expect(screen.queryByText(/tap to retry/)).not.toBeInTheDocument();
  });
});

describe('analysisStatus helpers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('withoutFailure drops only that document', () => {
    const f: AnalysisFailures = { a: 'busy', b: 'unreadable' };
    expect(withoutFailure(f, 'a')).toEqual({ b: 'unreadable' });
    expect(f).toEqual({ a: 'busy', b: 'unreadable' });
    expect(withoutFailure(f, 'zzz')).toBe(f);
  });

  it('failureReasonText falls back to the generic sentence', () => {
    expect(failureReasonText('limit')).toBe("Today's analysis limit was reached.");
    expect(failureReasonText(undefined)).toBe('Something went wrong on our side.');
    expect(failureReasonText('constructor')).toBe('Something went wrong on our side.');
  });

  it('fetchAnalysisFailures maps the reply and returns null when it cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      failures: [{ documentId: 'd1', reason: 'busy' }, { documentId: 'd2', reason: 'weird' }, { nope: 1 }],
    }), { status: 200 })));
    expect(await fetchAnalysisFailures()).toEqual({ d1: 'busy', d2: 'error' });

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    expect(await fetchAnalysisFailures()).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await fetchAnalysisFailures()).toBeNull();
  });
});
