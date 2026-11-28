import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus, ArrowRight } from 'lucide-react';
import { parseLabRange } from '@/lib/labValue';
import { formatLabDay } from '@/lib/health-trends';
import { latestUnitHistory } from '@/lib/resultTrends';

interface LabResult {
  id: string;
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  date_recorded: string | null;
  data_type: string;
  document_id: string | null;
}

interface TestComparisonTableProps {
  medicalData: LabResult[];
}

interface ComparisonRow {
  title: string;
  unit: string;
  readings: {
    date: string;
    value: number;
    status: string | null;
  }[];
  refRange: string | null;
  trend: 'improving' | 'worsening' | 'stable';
  changePercent: number;
  latestInRange: boolean;
}

const statusDot = (status: string | null) => {
  switch (status) {
    case 'normal': case 'expected': return 'bg-foreground/35';
    case 'abnormal': return 'bg-destructive/70';
    case 'critical': return 'bg-destructive';
    default: return 'bg-muted-foreground';
  }
};

export default function TestComparisonTable({ medicalData }: TestComparisonTableProps) {
  const comparisons = useMemo(() => {
    // Shared reading rules (resultTrends): decimal commas read, spellings
    // of one test together, the latest unit only, the same report uploaded
    // twice once.
    const rows: ComparisonRow[] = [];
    for (const history of latestUnitHistory(medicalData).values()) {
      if (history.length < 2) continue;
      const sorted = history.map(p => p.row);
      const title = sorted[sorted.length - 1].title.trim();
      const readings = history.map(p => ({
        // The day printed on the report, in every time zone.
        date: formatLabDay(p.day),
        value: p.value,
        status: p.row.status,
      }));

      const first = readings[0].value;
      const last = readings[readings.length - 1].value;
      const changePercent = first > 0 ? Math.round(((last - first) / first) * 100) : 0;

      // Determine if latest is in range
      let latestInRange = true;
      const refRange = sorted[sorted.length - 1].reference_range;
      if (refRange) {
        const parsed = parseLabRange(refRange, { sex: 'female' });
        if (parsed && (parsed.low != null || parsed.high != null)) {
          latestInRange = (parsed.low == null || last >= parsed.low) && (parsed.high == null || last <= parsed.high);
        }
      }

      const latestStatus = sorted[sorted.length - 1].status;
      const firstStatus = sorted[0].status;
      let trend: 'improving' | 'worsening' | 'stable' = 'stable';
      if (Math.abs(changePercent) <= 5) trend = 'stable';
      else if ((firstStatus === 'abnormal' || firstStatus === 'critical') && (latestStatus === 'normal' || latestStatus === 'expected')) trend = 'improving';
      else if ((firstStatus === 'normal' || firstStatus === 'expected') && (latestStatus === 'abnormal' || latestStatus === 'critical')) trend = 'worsening';
      else if (latestInRange) trend = changePercent > 0 ? 'stable' : 'stable';
      else trend = 'worsening';

      rows.push({
        title,
        unit: sorted[sorted.length - 1].unit || '',
        readings,
        refRange,
        trend,
        changePercent,
        latestInRange,
      });
    }

    // Sort: worsening first, then improving, then stable
    return rows.sort((a, b) => {
      const order = { worsening: 0, improving: 1, stable: 2 };
      return order[a.trend] - order[b.trend];
    });
  }, [medicalData]);

  if (comparisons.length === 0) return null;

  return (
    <div>
      <h3 className="text-sm font-medium mb-1 flex items-center gap-2">
        <ArrowRight className="h-4 w-4 text-primary" aria-hidden="true" />
        Test Comparison Over Time
      </h3>
      <p className="text-xs text-muted-foreground mb-3">
        Side-by-side comparison of tests taken at different times
      </p>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left p-3 text-xs font-medium text-muted-foreground">Test</th>
                  {/* Tests are taken on different days: each value carries its own date. */}
                  {Array.from({ length: Math.max(...comparisons.map(c => c.readings.length)) }).map((_, i) => (
                    <th key={i} className="text-center p-3 text-[10px] font-medium text-muted-foreground whitespace-nowrap">
                      {i === 0 ? 'Oldest' : <span className="sr-only">Reading {i + 1}</span>}
                    </th>
                  ))}
                  <th className="text-center p-3 text-xs font-medium text-muted-foreground">Change</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map(row => {
                  // Normalize column count to max readings
                  const maxReadings = Math.max(...comparisons.map(c => c.readings.length));

                  return (
                    <tr key={row.title} className="border-b border-border/50 last:border-0">
                      <td className="p-3">
                        <div className="flex items-center gap-2 min-w-[120px]">
                          <span className="text-xs font-medium">{row.title}</span>
                          {row.unit && <span className="text-[9px] text-muted-foreground">({row.unit})</span>}
                        </div>
                        {row.refRange && (
                          <p className="text-[9px] text-muted-foreground mt-0.5">Range: {row.refRange}</p>
                        )}
                      </td>
                      {row.readings.map((reading, i) => (
                        <td key={i} className="text-center p-3">
                          <div className="flex items-center justify-center gap-1">
                            <div className={`w-1.5 h-1.5 rounded-full ${statusDot(reading.status)}`} />
                            <span className={`text-sm font-mono font-medium ${
                              reading.status === 'critical' ? 'text-destructive' :
                              reading.status === 'abnormal' ? 'text-destructive' :
                              'text-foreground'
                            }`}>
                              {reading.value}
                            </span>
                          </div>
                          <p className="text-[9px] text-muted-foreground whitespace-nowrap mt-0.5">{reading.date}</p>
                        </td>
                      ))}
                      {/* Pad empty columns if this test has fewer readings */}
                      {Array.from({ length: maxReadings - row.readings.length }).map((_, i) => (
                        <td key={`empty-${i}`} className="text-center p-3">
                          <span className="text-muted-foreground">—</span>
                        </td>
                      ))}
                      <td className="text-center p-3">
                        <div className="flex items-center justify-center gap-1">
                          {row.trend === 'improving' ? (
                            <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : row.trend === 'worsening' ? (
                            <TrendingDown className="h-3.5 w-3.5 text-destructive" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          <span className={`text-xs font-medium ${
                            row.trend === 'improving' ? 'text-muted-foreground' :
                            row.trend === 'worsening' ? 'text-destructive' :
                            'text-muted-foreground'
                          }`}>
                            {row.changePercent > 0 ? '+' : ''}{row.changePercent}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
