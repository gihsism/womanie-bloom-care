import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MAX_TODAY, todayListNote, type MoreRow, type PrimaryAction, type Target, type TodayItem, type TodaySignals } from '@/lib/todayItems';

// The three simple blocks under Home's hero: the ranked "Today" list, the
// one filled button, and "More for <stage>". Rows are short (60 characters
// at most) with a chevron, and wrap rather than cut on a narrow phone; a target is a route or a Log sheet ('sheet:log' /
// 'sheet:medicines'), which the page opens via onSheet.

export type SheetKind = 'log' | 'medicines';

export function useGo(onSheet: (k: SheetKind) => void) {
  const navigate = useNavigate();
  return (target: Target) => {
    if (target.startsWith('sheet:')) onSheet(target.slice(6) as SheetKind);
    else navigate(target);
  };
}

function Row({ label, note, onClick }: { label: string; note?: string; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center justify-between gap-3 py-3 text-left text-[15px] hover:text-primary transition-colors"
      >
        {/* Wraps rather than cuts: on a phone a one-line row lost the end of
            the longer labels, which is where "call 144 now" sits (QA 2026-12-22). */}
        <span className="min-w-0 break-words">
          <span className="break-words" data-testid="today-row-label">{label}</span>
          {note && <span className="block text-sm text-muted-foreground" data-testid="today-row-note">{note}</span>}
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * `items` is the whole ranked list (lib/todayItems.ts rankedTodayItems):
 * the first MAX_TODAY show, the rest sit behind a quiet "N more" link, so
 * an urgent row always shows and nothing due is silently dropped.
 */
export function TodayList({ items, go, loadState }: { items: TodayItem[]; go: (t: Target) => void; loadState?: TodaySignals['loadState'] }) {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = open ? items : items.slice(0, MAX_TODAY);
  const hidden = items.length - shown.length;
  const note = todayListNote(items.length, loadState);
  return (
    <section className="mb-5" aria-labelledby="today-heading">
      <h2 id="today-heading" className="text-base font-semibold mb-1">Today</h2>
      {items.length === 0 ? (
        <p className="py-3 text-[15px] text-muted-foreground border-y border-border" role={loadState === 'failed' ? 'status' : undefined}>{note}</p>
      ) : (
        <ul ref={listRef} className="divide-y divide-border border-y border-border">
          {shown.map((i) => <Row key={i.id} label={i.label} note={i.note} onClick={() => go(i.target)} />)}
        </ul>
      )}
      {items.length > 0 && note && <p className="pt-2 text-sm text-muted-foreground" role="status">{note}</p>}
      {hidden > 0 && (
        <Button type="button" variant="link" size="sm" className="tap-target px-0 text-[15px]" onClick={() => {
          setOpen(true);
          // The "N more" button goes away: put focus on the first row it
          // revealed, not on <body>.
          requestAnimationFrame(() => listRef.current?.querySelectorAll('button')[MAX_TODAY]?.focus());
        }}>
          {hidden} more
        </Button>
      )}
    </section>
  );
}

// The one filled button; `secondary` adds a quiet text link under it
// (today's log, when the filled button opens a stage tool instead).
export function PrimaryButton({ action, secondary, go }: { action: PrimaryAction; secondary?: PrimaryAction | null; go: (t: Target) => void }) {
  if (!secondary) {
    return (
      <Button type="button" size="lg" className="w-full mb-8" onClick={() => go(action.target)}>
        {action.label}
      </Button>
    );
  }
  return (
    <div className="mb-8 flex flex-col items-center gap-1">
      <Button type="button" size="lg" className="w-full" onClick={() => go(action.target)}>
        {action.label}
      </Button>
      <Button type="button" variant="link" size="sm" className="tap-target text-[15px]" onClick={() => go(secondary.target)}>
        {secondary.label}
      </Button>
    </div>
  );
}

export function MoreForStage({ stage, rows, go }: { stage: string; rows: MoreRow[]; go: (t: Target) => void }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="more-heading">
      <h2 id="more-heading" className="text-base font-semibold mb-1">More for {stage.toLowerCase() === 'ivf' ? 'IVF' : stage.toLowerCase()}</h2>
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((r) => <Row key={r.label} label={r.label} onClick={() => go(r.target)} />)}
      </ul>
    </section>
  );
}

// The one link a Home hero carries: to the stage's detail page.
export function DetailsLink({ to, label = 'Details' }: { to: string; label?: string }) {
  return (
    <Link to={to} className="tap-target inline-flex items-center gap-1 mt-2 text-sm font-medium text-primary hover:underline">
      {label}
      <ChevronRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}
