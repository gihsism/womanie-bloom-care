import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useLifeEvents } from '@/hooks/useLifeEvents';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { dailyRows, feedSummary, weeklyLines, weeklySummary, type DayRow } from '@/lib/babyStats';

// Feeding, nappy and sleep statistics for one baby (last 7 days).
// Same look as the WHO growth chart: light grid at 60%, muted 10 px axis
// text, her baby's data in the brand primary. Feeds and sleep = primary
// (single series, the title names it); nappies wet = foreground, dirty =
// primary. Text stays in text colours, never series colours. Numbers
// only: counts and hours, no "enough" / "good" words.
const WET = 'hsl(var(--foreground))';
const DIRTY = 'hsl(var(--primary))';

const fmtMin = (m: number | null) => {
  if (m === null) return '—';
  const h = Math.floor(m / 60); const min = Math.round(m % 60);
  return h === 0 ? `${min}m` : min === 0 ? `${h}h` : `${h}h ${min}m`;
};

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border-t border-border pt-2 text-left">
      <div className="label-mono !text-[10px]">{label}</div>
      <div className="font-display text-[22px] leading-tight mt-0.5">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

const axis = { fontSize: 10, fill: 'hsl(var(--muted-foreground))' };

function ChartTip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-2 py-1 text-xs shadow-sm">
      <div className="font-medium mb-0.5">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-1.5 text-foreground">
          <span className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color }} />
          {p.name}: {p.value}
        </div>
      ))}
    </div>
  );
}

export default function BabyStatsTab({ babyId, onGoTo }: { babyId: string; onGoTo?: (tab: string) => void }) {
  const feeds = useLifeEvents('feed', { babyId, limit: 500 });
  const nappies = useLifeEvents('nappy', { babyId, limit: 500 });
  const sleeps = useLifeEvents('baby_sleep', { babyId, limit: 500 });
  const [showTable, setShowTable] = useState(false);
  const rows: DayRow[] = useMemo(() => dailyRows(feeds.events, nappies.events, new Date(), 7, sleeps.events), [feeds.events, nappies.events, sleeps.events]);
  const sleepRows = useMemo(() => rows.map(r => ({ label: r.label, hours: Math.round((r.sleepMin / 60) * 10) / 10 })), [rows]);
  const s = useMemo(() => feedSummary(feeds.events, new Date()), [feeds.events]);
  const week = useMemo(() => weeklySummary(feeds.events, nappies.events, sleeps.events, new Date()), [feeds.events, nappies.events, sleeps.events]);

  if (!feeds.loaded || !nappies.loaded || !sleeps.loaded) return <p className="text-xs text-muted-foreground">Loading…</p>;
  const sideTotal = s.left + s.right;
  const hasFeeds = rows.some(r => r.feeds > 0);
  const hasNappies = rows.some(r => r.wet + r.dirty > 0);
  const hasSleep = rows.some(r => r.sleepMin > 0);

  return (
    <div className="space-y-4">
      {(feeds.error || nappies.error) && <p role="alert" className="text-xs text-destructive">{feeds.error || nappies.error}</p>}

      <section className="space-y-2">
        <h4 className="label-mono">Feeding · last 24 hours</h4>
        <div className="grid grid-cols-3 gap-x-4 gap-y-3">
          <Tile label="Feeds" value={String(s.feeds24h)} />
          <Tile label="Average gap" value={fmtMin(s.avgGapMin)} />
          <Tile label="Longest stretch" value={fmtMin(s.longestStretchMin)} />
        </div>
        <div className="grid grid-cols-3 gap-x-4 gap-y-3">
          <Tile label="Feeds a day" value={s.avgFeedsPerDay === null ? '—' : s.avgFeedsPerDay.toFixed(1)} hint="7-day average" />
          <Tile label="Left / right" value={sideTotal ? `${s.left} / ${s.right}` : '—'} hint="7 days" />
          <Tile label="Bottle" value={s.bottleMlWindow ? `${s.bottleMlWindow} ml` : '—'} hint="7 days" />
        </div>
      </section>

      <section className="space-y-1">
        <h4 className="label-mono">Feeds per day</h4>
        {hasFeeds ? (
          <div className="h-40 text-primary" role="img" aria-label={`Feeds per day, last 7 days: ${rows.map(r => `${r.label} ${r.feeds}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} />
                <Bar dataKey="feeds" name="Feeds" fill="currentColor" radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground space-y-2">
            <p>No feeds logged yet. Log feeds in the Feed tab and they’ll be counted here.</p>
            {onGoTo && <Button size="sm" variant="outline" onClick={() => onGoTo('feed')}>Log a feed</Button>}
          </div>
        )}
      </section>

      <section className="space-y-1">
        <div className="flex items-center justify-between">
          <h4 className="label-mono">Nappies per day</h4>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: WET }} />Wet</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: DIRTY }} />Dirty</span>
          </div>
        </div>
        {hasNappies ? (
          <div className="h-40" role="img" aria-label={`Nappies per day, last 7 days: ${rows.map(r => `${r.label} ${r.wet} wet ${r.dirty} dirty`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} />
                <Bar dataKey="wet" name="Wet" stackId="n" fill={WET} stroke="hsl(var(--card))" strokeWidth={2} maxBarSize={12} isAnimationActive={false} />
                <Bar dataKey="dirty" name="Dirty" stackId="n" fill={DIRTY} stroke="hsl(var(--card))" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground space-y-2">
            <p>No nappies logged yet. Tap Wet, Dirty or Both in the Nappy tab.</p>
            {onGoTo && <Button size="sm" variant="outline" onClick={() => onGoTo('nappy')}>Log a nappy</Button>}
          </div>
        )}
      </section>

      <section className="space-y-1">
        <h4 className="label-mono">Sleep per day (hours)</h4>
        {hasSleep ? (
          <div className="h-40 text-primary" role="img" data-testid="sleep-chart"
            aria-label={`Sleep per day, last 7 days: ${rows.map(r => `${r.label} ${fmtMin(r.sleepMin)}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sleepRows} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip content={<ChartTip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} />
                <Bar dataKey="hours" name="Hours asleep" fill="currentColor" radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground space-y-2">
            <p>No sleep logged yet. Start the timer in the Sleep tab or add an earlier sleep.</p>
            {onGoTo && <Button size="sm" variant="outline" onClick={() => onGoTo('sleep')}>Log a sleep</Button>}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">A sleep over midnight is split between the two days.</p>
      </section>

      <section className="space-y-2" data-testid="baby-week-summary">
        <h4 className="label-mono">Last 7 days · for the paediatrician</h4>
        <div className="text-sm space-y-0.5">
          {weeklyLines(week).map(l => <p key={l}>{l}</p>)}
        </div>
        <p className="text-[11px] text-muted-foreground">The 7 full days before today. Averages count only the days with entries.</p>
        <Button asChild size="sm" variant="outline" className="gap-1.5">
          <Link to={`/dashboard/baby/summary/print?baby=${encodeURIComponent(babyId)}`}><Printer className="h-3.5 w-3.5" />Print weekly summary</Link>
        </Button>
      </section>

      <button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => setShowTable(v => !v)}>
        {showTable ? 'Hide table' : 'Show as table'}
      </button>
      {showTable && (
        <table className="w-full text-xs">
          <thead><tr className="text-muted-foreground text-left">
            <th className="font-normal py-1">Day</th><th className="font-normal">Feeds</th><th className="font-normal">Breast</th><th className="font-normal">Bottle</th><th className="font-normal">Wet</th><th className="font-normal">Dirty</th><th className="font-normal">Sleep</th>
          </tr></thead>
          <tbody>
            {[...rows].reverse().map(r => (
              <tr key={r.date} className="border-t">
                <td className="py-1">{r.label}</td><td>{r.feeds}</td><td>{r.breastMin ? fmtMin(r.breastMin) : '—'}</td>
                <td>{r.bottleMl ? `${r.bottleMl} ml` : '—'}</td><td>{r.wet}</td><td>{r.dirty}</td><td>{r.sleepMin ? fmtMin(r.sleepMin) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-[10px] text-muted-foreground">Every baby is different. If feeding or nappies worry you, talk to your midwife, the free parent advice service (Mütter- und Väterberatung) or your paediatrician.</p>
    </div>
  );
}
