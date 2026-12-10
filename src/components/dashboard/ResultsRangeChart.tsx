import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { BarChart3 } from 'lucide-react';
import { labNumber, parseLabRange } from '@/lib/labValue';

interface LabResult {
  id: string;
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  data_type: string;
}

interface ResultsRangeChartProps {
  medicalData: LabResult[];
}

interface ChartItem {
  title: string;
  value: number;
  low: number;
  high: number;
  unit: string;
  percent: number; // 0-100 where value falls in range (50 = middle)
  status: string | null;
}

const statusColor = (status: string | null) => {
  switch (status) {
    case 'normal': case 'expected': return 'bg-foreground/35';
    case 'abnormal': return 'bg-destructive/70';
    case 'critical': return 'bg-destructive';
    default: return 'bg-primary';
  }
};

export default function ResultsRangeChart({ medicalData }: ResultsRangeChartProps) {
  const items = useMemo(() => {
    const labs = medicalData.filter(d =>
      d.data_type === 'lab_result' && d.value && d.reference_range && labNumber(d.value) !== null
    );

    const results: ChartItem[] = [];
    const seen = new Set<string>();

    labs.forEach(lab => {
      if (seen.has(lab.title)) return;
      seen.add(lab.title);

      const val = labNumber(lab.value) as number;
      const parsed = parseLabRange(lab.reference_range, { sex: 'female' });
      if (!parsed || parsed.low == null || parsed.high == null) return;

      const low = parsed.low;
      const high = parsed.high;
      const range = high - low;
      if (range <= 0) return;

      // Calculate position: extend range by 30% on each side for visualization
      const extLow = low - range * 0.3;
      const extHigh = high + range * 0.3;
      const extRange = extHigh - extLow;
      const percent = Math.max(0, Math.min(100, ((val - extLow) / extRange) * 100));

      results.push({
        title: lab.title,
        value: val,
        low,
        high,
        unit: lab.unit || '',
        percent,
        status: lab.status,
      });
    });

    // Sort: abnormal/critical first, then by name
    return results.sort((a, b) => {
      const order: Record<string, number> = { critical: 0, abnormal: 1, expected: 2, normal: 3 };
      const aOrder = order[a.status || 'normal'] ?? 3;
      const bOrder = order[b.status || 'normal'] ?? 3;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.title.localeCompare(b.title);
    });
  }, [medicalData]);

  if (items.length === 0) return null;

  // Calculate where the "healthy zone" is in the bar (30% to 70% of the extended range)
  const healthyStart = 23; // ~30% / 130% normalized
  const healthyEnd = 77;   // ~100% / 130% normalized

  return (
    <div>
      <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
        Your results vs your lab's ranges
      </h3>
      <Card>
        <CardContent className="p-4 space-y-3">
          {items.map(item => (
            <div key={item.title} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium truncate flex-1">{item.title}</span>
                <span className={`text-xs font-mono font-medium ml-2 ${
                  item.status === 'critical' ? 'text-destructive' :
                  item.status === 'abnormal' ? 'text-destructive' :
                  'text-muted-foreground'
                }`}>
                  {item.value} {item.unit}
                  {(item.status === 'critical' || item.status === 'abnormal') && (
                    <span className="sr-only">, outside your lab's range</span>
                  )}
                </span>
              </div>
              <div className="relative h-5 rounded-full bg-muted overflow-hidden">
                {/* Healthy zone */}
                <div
                  className="absolute top-0 bottom-0 bg-muted/60"
                  style={{ left: `${healthyStart}%`, width: `${healthyEnd - healthyStart}%` }}
                />
                {/* Value marker */}
                <div
                  className={`absolute top-0.5 bottom-0.5 w-2.5 rounded-full ${statusColor(item.status)} shadow-sm`}
                  style={{ left: `calc(${item.percent}% - 5px)` }}
                />
                {/* Range labels */}
                <span className="absolute left-1 top-0.5 text-[8px] text-muted-foreground">{item.low}</span>
                <span className="absolute right-1 top-0.5 text-[8px] text-muted-foreground">{item.high}</span>
              </div>
            </div>
          ))}
          <p className="text-[9px] text-muted-foreground pt-1">
            Shaded zone = your lab's range. Dot shows where your value falls.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
