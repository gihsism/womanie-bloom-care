import { useCallback, useEffect, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * "Feed saved ✓ [Undo]" under the buttons. With an undo it stays 8 s;
 * Undo runs once, then says "Removed." (or that it could not undo, when
 * the undo resolves false or throws). Plain confirmations go after 2.5 s.
 * Used by the baby tracker tabs and Home's baby card.
 */
export function useUndoNotice({ className = '' }: { className?: string } = {}) {
  const region = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ text: string; undo?: () => Promise<unknown> } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, undo?: () => Promise<unknown>) => {
    window.clearTimeout(timer.current);
    setState({ text, undo });
    timer.current = window.setTimeout(() => {
      // Undo is about to go: if it had focus, keep focus on the region.
      const r = region.current;
      if (r && r !== document.activeElement && r.contains(document.activeElement)) r.focus();
      setState(null);
    }, undo ? 8000 : 2500);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // The status region is always in the page (empty and screen-reader-only
  // when there is nothing to say): a live region added together with its
  // text is often not read out (VoiceOver, TalkBack), so "Feed saved ✓"
  // went unheard (A11Y 2026-12-25). Same look when it shows.
  const node = (
    <div ref={region} role="status" tabIndex={-1} data-testid="baby-notice"
      className={state ? `flex items-center justify-center gap-3 text-sm outline-none ${className}` : 'sr-only'}>
      {state && <span className="text-primary">{state.text}</span>}
      {state?.undo && (
        <Button size="sm" variant="outline" className="tap-target h-8 gap-1" onClick={() => {
          const u = state.undo as () => Promise<unknown>;
          setState(null);
          // Undo goes away with the notice: keep focus here (not <body>),
          // where "Removed." is about to be said.
          region.current?.focus();
          // The undo resolves false (or throws) when the delete did not go through:
          // never say "Removed." for an entry that is still saved.
          void u().then(r => r !== false, () => false)
            .then(ok => show(ok ? 'Removed.' : 'Could not undo. Check your connection and try again.'));
        }}>
          <Undo2 className="h-3.5 w-3.5" /> Undo
        </Button>
      )}
    </div>
  );
  return [node, show] as const;
}
