import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ChevronDown } from 'lucide-react';
import {
  Droplet,
  HeartPulse,
  Flame,
  Pill,
  Shield,
  Zap,
  Brain,
  type LucideIcon,
} from 'lucide-react';
import { labNumber, parseLabRange } from '@/lib/labValue';
import { isOutsideRange, labFlag, latestPerTest } from '@/lib/labFlags';

interface LabResult {
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  data_type: string;
}

interface HealthCategoriesProps {
  medicalData: LabResult[];
}

interface Category {
  name: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
  barColor: string;
  tests: string[];
}

const CATEGORIES: Category[] = [
  { name: 'Blood Health', icon: Droplet, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['hemoglobin', 'ferritin', 'iron', 'hematocrit', 'mcv', 'mch', 'mchc', 'rdw', 'red blood cells', 'platelets', 'white blood cells', 'neutrophils', 'lymphocytes', 'monocytes', 'eosinophils', 'basophils'] },
  { name: 'Hormones & Cycle', icon: HeartPulse, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['estradiol', 'progesterone', 'fsh', 'lh', 'hcg', 'amh', 'prolactin', 'testosterone', 'dhea', 'shbg'] },
  { name: 'Thyroid', icon: Zap, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['tsh', 't3', 't4', 'ft3', 'ft4', 'free t3', 'free t4', 'anti-tpo', 'anti-tg', 'thyroglobulin'] },
  { name: 'Metabolic & Sugar', icon: Flame, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['glucose', 'fasting glucose', 'hba1c', 'insulin', 'c-peptide', 'cholesterol', 'total cholesterol', 'ldl', 'hdl', 'triglycerides'] },
  { name: 'Liver', icon: Shield, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['alt', 'ast', 'ggt', 'bilirubin', 'direct bilirubin', 'alkaline phosphatase', 'albumin', 'total protein'] },
  { name: 'Kidney', icon: Droplet, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['creatinine', 'urea', 'bun', 'gfr', 'egfr', 'uric acid', 'cystatin'] },
  { name: 'Vitamins & Minerals', icon: Pill, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['vitamin d', 'vitamin b12', 'folate', 'folic acid', 'calcium', 'magnesium', 'phosphate', 'potassium', 'sodium', 'zinc', 'selenium'] },
  { name: 'Immunity & Inflammation', icon: Brain, color: 'text-primary', bgColor: 'bg-primary/5', barColor: 'bg-primary/60',
    tests: ['crp', 'esr', 'ana', 'anti-tpo', 'anticardiolipin', 'd-dimer', 'fibrinogen', 'complement', 'immunoglobulin'] },
];

/**
 * Does a result's title belong to a test name in a category? Short names
 * (ALT, AST, LH, ANA, MCH, T4...) must stand as their own word, otherwise
 * "Fasting Glucose" counts as liver (f-AST-ing), "Health" as ALT and "MCHC" as
 * MCH. Longer names match anywhere in the title ("Ferritin (serum)").
 */
export function titleHasTest(title: string, test: string): boolean {
  const t = title.toLowerCase();
  if (test.length > 3) return t.includes(test);
  const esc = test.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z\u00c0-\u024f])${esc}($|[^a-z\u00c0-\u024f])`).test(t);
}

const statusDot = (s: string | null) =>
  s === 'critical' ? 'bg-destructive' : s === 'abnormal' ? 'bg-destructive/60' : s === 'expected' ? 'bg-foreground/50' : 'bg-foreground/25';

function MiniBar({ value, refRange, status }: { value: string | null; refRange: string | null; status: string | null }) {
  if (!value || !refRange) return null;
  const val = labNumber(value);
  if (val === null) return null;
  const parsed = parseLabRange(refRange, { sex: 'female' });
  if (!parsed || parsed.low == null || parsed.high == null) return null;
  const low = parsed.low;
  const high = parsed.high;
  const range = high - low;
  if (range <= 0) return null;
  const ext = range * 0.3;
  const pct = Math.max(0, Math.min(100, ((val - (low - ext)) / (range + ext * 2)) * 100));
  const barColor = status === 'critical' ? 'bg-destructive' : status === 'abnormal' ? 'bg-destructive/70' : 'bg-foreground/35';

  return (
    <div className="w-16 h-2 rounded-full bg-muted relative overflow-hidden">
      <div className="absolute top-0 bottom-0 bg-muted/60" style={{ left: '23%', width: '54%' }} />
      <div className={`absolute top-0 bottom-0 w-1.5 rounded-full ${barColor}`} style={{ left: `calc(${pct}% - 3px)` }} />
    </div>
  );
}

export default function HealthCategories({ medicalData }: HealthCategoriesProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const categories = useMemo(() => {
    // One row per test: its latest reading (shared rule, labFlags).
    const labs = latestPerTest(medicalData.filter(d => d.data_type === 'lab_result' && d.value));

    return CATEGORIES.map(cat => {
      const matchingLabs = labs.filter(lab =>
        cat.tests.some(t => titleHasTest(lab.title, t))
      );
      if (matchingLabs.length === 0) return null;

      const normal = matchingLabs.filter(l => l.status === 'normal' || l.status === 'expected').length;
      const total = matchingLabs.length;
      const score = total > 0 ? Math.round((normal / total) * 100) : 0;
      const hasIssues = matchingLabs.some(l => isOutsideRange(l.status));
      const hasCritical = matchingLabs.some(l => labFlag(l.status) === 'urgent');

      // Sort: critical first, then abnormal, then rest
      const sorted = [...matchingLabs].sort((a, b) => {
        const order: Record<string, number> = { critical: 0, abnormal: 1, expected: 2, normal: 3 };
        return (order[a.status || 'normal'] ?? 3) - (order[b.status || 'normal'] ?? 3);
      });

      return { ...cat, matchingLabs: sorted, score, total, normal, hasIssues, hasCritical };
    }).filter(Boolean) as (Category & { matchingLabs: LabResult[]; score: number; total: number; normal: number; hasIssues: boolean; hasCritical: boolean })[];
  }, [medicalData]);

  if (categories.length === 0) return null;

  const toggle = (name: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  return (
    <div>
      <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
        <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
        Health by Category
      </h3>
      <div className="space-y-2.5">
        {categories.map(cat => {
          const Icon = cat.icon;
          const isOpen = expanded.has(cat.name);
          const flagged = cat.matchingLabs.filter(l => isOutsideRange(l.status));

          return (
            <Card key={cat.name} className={`overflow-hidden ${
              cat.hasCritical ? 'border-destructive/30' :
              cat.hasIssues ? 'border-destructive/20' : ''
            }`}>
              <button
                onClick={() => toggle(cat.name)}
                className="w-full p-4 flex items-center gap-3 hover:bg-muted/30 transition-colors text-left"
              >
                <div className={`w-10 h-10 rounded-xl ${cat.bgColor} flex items-center justify-center flex-shrink-0`}>
                  <Icon className={`h-5 w-5 ${cat.color}`} aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{cat.name}</p>
                    <span className={`text-sm font-medium ${
                      cat.score >= 80 ? 'text-muted-foreground' : cat.score >= 50 ? 'text-destructive' : 'text-destructive'
                    }`}>{cat.score}%</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <Progress value={cat.score} aria-label={`${cat.name} score`} className="h-1 flex-1 bg-muted" indicatorClassName={cat.score >= 80 ? 'bg-foreground/35' : cat.score >= 50 ? 'bg-destructive/70' : 'bg-destructive'} />
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {cat.normal}/{cat.total} ok
                      {flagged.length > 0 && ` · ${flagged.length} flagged`}
                    </span>
                  </div>
                </div>
                <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="px-4 pb-4 border-t border-border/50 pt-3">
                  <div className="space-y-2">
                    {cat.matchingLabs.map((lab, i) => (
                      <div key={i} className={`flex items-center gap-2.5 py-1.5 px-2.5 rounded-lg ${
                        lab.status === 'critical' ? 'bg-destructive/10' :
                        lab.status === 'abnormal' ? 'bg-destructive/5' : ''
                      }`}>
                        <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${statusDot(lab.status)}`} />
                        <span className="text-xs font-medium flex-1 min-w-0 truncate">{lab.title}</span>
                        <MiniBar value={lab.value} refRange={lab.reference_range} status={lab.status} />
                        <span className={`text-xs font-mono font-medium whitespace-nowrap ${
                          lab.status === 'critical' ? 'text-destructive' :
                          lab.status === 'abnormal' ? 'text-destructive' :
                          'text-foreground'
                        }`}>
                          {lab.value}{lab.unit ? ` ${lab.unit}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
