import { useState } from 'react';
import { Scale, ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { METHODS } from '@/lib/stageGuides';

// "Methods compared" on the contraception stage page: how well each
// method works with typical use (NHS), how often she has to think about
// it, hormones or not. Folded until opened.

export default function MethodComparisonCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="p-4" data-testid="method-comparison">
      <button type="button" className="flex w-full items-start gap-2 text-left" aria-expanded={open} aria-controls="method-comparison-panel" onClick={() => setOpen(o => !o)}>
        <Scale className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span role="heading" aria-level={2} className="block text-sm font-semibold">Contraception methods compared</span>
          <span className="block text-xs text-muted-foreground mt-0.5">How well each works in everyday life, how often you think about it, and whether it has hormones.</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground mt-0.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id="method-comparison-panel" className="mt-3 space-y-2">
          <p className="text-xs text-muted-foreground">
            "Works" = out of 100 people using the method for a year, how many do not get pregnant, the way people really use it (forgotten pills, late injections included).
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {METHODS.map(m => (
              <li key={m.name} className="py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{m.name}</span>
                  <span className="text-sm tabular-nums font-semibold text-primary whitespace-nowrap">{m.typical}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {m.thinkAbout} · Hormones: {m.hormones}{m.note ? ` · ${m.note}` : ''}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-xs">Methods you do not have to remember (implant, coils) work best. Only condoms protect against sexually transmitted infections.</p>
          <p className="text-[10px] text-muted-foreground">Figures as given by the NHS contraception guide (typical use). Your gynaecologist or a sexual health centre can help you choose.</p>
        </div>
      )}
    </Card>
  );
}
