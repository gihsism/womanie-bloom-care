import { Droplet, Sparkles, Heart, CloudRain, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CalendarLegendProps {
  selectedMode: string;
}

const CalendarLegend = ({ selectedMode }: CalendarLegendProps) => {
  if (['pregnancy', 'menopause', 'post-menopause'].includes(selectedMode)) {
    return null;
  }

  // Each swatch carries the small icon the calendar day shows (period drop,
  // fertile heart, ovulation sparkle, PMS cloud) or its dashed edge, so the
  // key does not rest on colour alone (A11Y 2026-12-22).
  const legendItems: Array<{ label: string; bgClass: string; icon?: LucideIcon; iconClass?: string }> = [
    { label: 'Period', bgClass: 'bg-primary', icon: Droplet, iconClass: 'text-primary-foreground fill-current' },
    { label: 'Predicted', bgClass: 'bg-primary/15 border-2 border-dashed border-primary/40' },
    { label: 'Window', bgClass: 'bg-primary/5 border border-dashed border-primary/30' },
    { label: 'Fertile', bgClass: 'bg-accent', icon: Heart, iconClass: 'text-accent-foreground' },
    { label: 'Ovulation', bgClass: 'bg-secondary', icon: Sparkles, iconClass: 'text-secondary-foreground' },
    { label: 'PMS', bgClass: 'bg-amber-100 dark:bg-amber-900/30', icon: CloudRain, iconClass: 'text-amber-600 dark:text-amber-400' },
  ];

  const signalItems = [
    { label: 'Symptoms', bgClass: 'bg-destructive' },
    { label: 'Intimacy', bgClass: 'bg-primary/70' },
    { label: 'Mood', bgClass: 'bg-secondary/70' },
  ];

  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {legendItems.map((item) => (
          <div key={item.label} className="flex items-center gap-1.5">
            <div className={cn("w-4 h-4 rounded-full flex items-center justify-center", item.bgClass)} aria-hidden="true">
              {item.icon && <item.icon className={cn("h-2.5 w-2.5", item.iconClass)} />}
            </div>
            <span className="text-xs text-muted-foreground">{item.label}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {signalItems.map((item) => (
          <div key={item.label} className="flex items-center gap-1.5">
            <div className={cn("w-2 h-2 rounded-full", item.bgClass)} aria-hidden="true" />
            <span className="text-xs text-muted-foreground">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CalendarLegend;
