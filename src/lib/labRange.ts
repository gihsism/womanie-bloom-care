// Her lab's own verdict on a result, when the report gives one. Labs use
// different methods, units and populations, so when the report prints a
// reference range or a high / low flag, the insights follow it instead of
// the app's fixed lines (the same rule the upload analyser follows for the
// status, api/analyze-document.ts rule H). The value and the range are in
// the same unit (both as printed), so nothing is converted here.
//
//   1. A printed range: below its low end = low, above its high end = high,
//      otherwise in range.
//   2. No usable range, but a direction flag (high / low / H / L /
//      elevated / decreased): that side.
//   3. Otherwise (no range; "abnormal" without a direction; "normal" that the
//      analyser may have judged itself): null, and the app's line decides.

import { labNumber, parseLabRange } from '@/lib/labValue';

export type LabSide = 'low' | 'in' | 'high';

export interface LabRowLike {
  title?: string | null;
  value: string | number | null;
  unit?: string | null;
  reference_range?: string | null;
  status?: string | null;
}

const HIGH = new Set(['high', 'h', 'elevated', 'above', 'hoch', '+']);
const LOW = new Set(['low', 'l', 'decreased', 'below', 'tief', 'niedrig', '-']);

export function labSide(r: LabRowLike): LabSide | null {
  const v = labNumber(r.value);
  if (v == null) return null;
  const range = parseLabRange(r.reference_range ?? null, { title: r.title ?? undefined, unit: r.unit ?? undefined });
  if (range && !range.check && (range.low != null || range.high != null)) {
    if (range.low != null && v < range.low) return 'low';
    if (range.high != null && v > range.high) return 'high';
    return 'in';
  }
  const s = String(r.status ?? '').trim().toLowerCase();
  if (HIGH.has(s)) return 'high';
  if (LOW.has(s)) return 'low';
  return null;
}

/** Below the line: her lab's verdict when it gives one, else the app's line (value already in the line's unit). */
export function isLowBy(side: LabSide | null, value: number, line: number): boolean {
  return side ? side === 'low' : value < line;
}

/** Above the line: her lab's verdict when it gives one, else the app's line. */
export function isHighBy(side: LabSide | null, value: number, line: number): boolean {
  return side ? side === 'high' : value > line;
}

/** "below your lab's range (15-150)" / "above your lab's range" for the sentence; '' when the lab gave no verdict. */
export function labRangeWords(side: LabSide | null, range: string | null | undefined): string {
  if (side !== 'low' && side !== 'high') return '';
  const r = (range ?? '').trim();
  return `${side === 'low' ? 'below' : 'above'} your lab's range${r ? ` (${r})` : ''}`;
}
