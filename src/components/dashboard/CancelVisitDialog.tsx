import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cancelAppointmentConfirm } from '@/lib/confirmCopy';
import { MAX_PATIENT_CANCEL_REASON } from '@/lib/patientCancelNote';

// The patient's "Cancel this visit?" dialog on Visits: the same words as
// before (who, when, Undo afterwards), plus an optional reason her doctor
// sees with the cancelled visit. Leaving the box empty cancels as before.

export interface CancelVisitTarget {
  doctorLabel: string;
  when: string;
}

interface Props {
  target: CancelVisitTarget | null;
  busy: boolean;
  onKeep: () => void;
  onConfirm: (reason: string) => void;
}

const CancelVisitDialog = ({ target, busy, onKeep, onConfirm }: Props) => {
  const [reason, setReason] = useState('');
  // A fresh, empty box every time the dialog opens for a visit.
  const open = target !== null;
  useEffect(() => { if (open) setReason(''); }, [open]);
  const copy = target ? cancelAppointmentConfirm(target.doctorLabel, target.when) : null;

  return (
    <Dialog open={open}onOpenChange={o => { if (!o && !busy) onKeep(); }}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={e => {
            e.preventDefault();
            if (target && !busy) onConfirm(reason.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>{copy?.title ?? 'Cancel this visit?'}</DialogTitle>
            <DialogDescription>{copy?.description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            <Label htmlFor="patient-cancel-reason">
              Reason <span className="font-normal text-muted-foreground">(optional, your doctor will see it)</span>
            </Label>
            <Textarea
              id="patient-cancel-reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. I'm unwell that day and will book another time."
              maxLength={MAX_PATIENT_CANCEL_REASON}
              rows={3}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onKeep} disabled={busy}>
              {copy?.cancelLabel ?? 'Keep visit'}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? 'Cancelling…' : copy?.confirmLabel ?? 'Cancel visit'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CancelVisitDialog;
