import { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { Guide } from '@/lib/stageGuides';

// One short, sourced answer from lib/stageGuides.ts, folded to its title
// and intro until opened, so the stage page does not grow by a screen.

export default function GuideCard({ guide, defaultOpen = false }: { guide: Guide; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `guide-${guide.id}`;
  return (
    <Card className="p-4" data-testid={`guide-${guide.id}`}>
      <button type="button" className="flex w-full items-start gap-2 text-left" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(o => !o)}>
        <BookOpen className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span role="heading" aria-level={2} className="block text-sm font-semibold">{guide.title}</span>
          <span className="block text-xs text-muted-foreground mt-0.5">{guide.intro}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground mt-0.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} className="mt-3 space-y-3">
          {guide.sections.map((s, i) => (
            <div key={s.heading ?? i}>
              {s.heading && <p className="text-xs font-semibold mb-1">{s.heading}</p>}
              <ul className="text-sm space-y-1 list-disc pl-4">
                {s.points.map(p => <li key={p}>{p}</li>)}
              </ul>
            </div>
          ))}
          {guide.seeDoctor && (
            <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs text-foreground/90">{guide.seeDoctor}</p>
          )}
          <p className="text-[10px] text-muted-foreground">Based on {guide.source.replace(/\.$/, '')}.</p>
        </div>
      )}
    </Card>
  );
}
