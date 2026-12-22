import { ExternalLink } from 'lucide-react';
import { RESEARCH_DISCLAIMER, type ChatSource } from '@/lib/research-sources';

// Compact "Sources" list under an AI answer: only the research-library
// items the answer actually cited, numbered as in the text.
export function ChatSources({ sources, onBrowse }: { sources: ChatSource[]; onBrowse?: () => void }) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-3 pt-2.5 border-t border-border/70" role="group" aria-label="Sources">
      <p className="label-mono !text-[0.625rem] mb-1.5">Sources</p>
      <ol className="space-y-1.5">
        {sources.map((s) => (
          <li key={s.n} className="flex gap-2 text-xs leading-snug">
            <span className="font-display text-primary tabular-nums w-4 shrink-0 text-right">{s.n}</span>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 group/src hover:text-primary"
            >
              <span className="line-clamp-2 break-words">{s.title}</span>
              <span className="block text-[0.6875rem] text-muted-foreground">
                {s.source} · {s.year}
                {s.fulltext && <> · Full text, {s.fulltext}</>}
                <ExternalLink className="inline h-2.5 w-2.5 ml-1 -mt-0.5 opacity-70" aria-hidden />
              </span>
            </a>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[0.65625rem] leading-snug text-muted-foreground">
        {RESEARCH_DISCLAIMER}
        {onBrowse && (
          <>
            {' '}
            <button type="button" onClick={onBrowse} className="text-primary hover:underline underline-offset-2">
              Browse the research library
            </button>
          </>
        )}
      </p>
    </div>
  );
}
