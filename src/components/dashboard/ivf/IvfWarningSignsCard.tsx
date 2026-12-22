import { AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { With144 } from '@/components/HelpNumbers';
import { IVF_144_LINE, IVF_CLINIC_NOW_LINE, IVF_OHSS_WHY, showsIvfRedFlags } from '@/lib/ivfRedFlags';

// IVF warning signs (lib/ivfRedFlags.ts, QA 2026-12-22): one triage, 144
// first, from stimulation to the test. Hidden in the preparation phase.

export default function IvfWarningSignsCard({ phase }: { phase: string | null }) {
  if (!showsIvfRedFlags(phase)) return null;
  return (
    <Card className="p-4 space-y-2 border-destructive/30" id="ivf-warning-signs" data-testid="ivf-warning-signs">
      <h4 aria-level={3} className="font-semibold flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
        Warning signs
      </h4>
      <p className="text-sm font-medium"><With144 text={IVF_144_LINE} /></p>
      <p className="text-sm">{IVF_CLINIC_NOW_LINE}</p>
      <p className="text-xs text-muted-foreground">{IVF_OHSS_WHY}</p>
    </Card>
  );
}
