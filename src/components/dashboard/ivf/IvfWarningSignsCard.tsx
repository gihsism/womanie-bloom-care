import { AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { With144 } from '@/components/HelpNumbers';
import {
  IVF_144_LINE, IVF_CLINIC_NOW_LINE, IVF_CLINIC_NOW_LINE_FROZEN, IVF_OHSS_WHY, IVF_PAIN_RELIEF_LINE, IVF_WHY_FROZEN, showsIvfRedFlags,
} from '@/lib/ivfRedFlags';

// IVF warning signs (lib/ivfRedFlags.ts, QA 2026-12-22): one triage, 144
// first, from stimulation to the test. Hidden in the preparation phase.

// frozen: a frozen transfer (no stimulation, trigger or retrieval in her
// dates): no OHSS text (review 2026-12-22 g).
export default function IvfWarningSignsCard({ phase, frozen = false }: { phase: string | null; frozen?: boolean }) {
  if (!showsIvfRedFlags(phase)) return null;
  return (
    <Card className="p-4 space-y-2 border-destructive/30" id="ivf-warning-signs" data-testid="ivf-warning-signs">
      <h4 aria-level={3} className="font-semibold flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
        Warning signs
      </h4>
      <p className="text-sm font-medium"><With144 text={IVF_144_LINE} /></p>
      <p className="text-sm">{frozen ? IVF_CLINIC_NOW_LINE_FROZEN : IVF_CLINIC_NOW_LINE}</p>
      <p className="text-xs text-muted-foreground">{frozen ? IVF_WHY_FROZEN : IVF_OHSS_WHY}</p>
      <p className="text-xs text-muted-foreground" data-testid="ivf-pain-relief">{IVF_PAIN_RELIEF_LINE}</p>
    </Card>
  );
}
