import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Copy, Loader2 } from 'lucide-react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/components/ConfirmDialog';
import { errorMessage } from '@/lib/errors';
import {
  DEFAULT_CALENDAR_PREFS, feedLinks, loadFeed, newFeedLink, readStoredToken, saveFeedPrefs,
  storeToken, turnOffFeed, type CalendarPrefs, type FeedState,
} from '@/lib/calendarFeed';

// Me -> Calendar: her visits and reminders in Apple Calendar, Google
// Calendar, Outlook or any calendar app, through a private link the app
// refreshes by itself (api/_routes/calendar/feed.ts). Titles stay discreet
// unless she turns on "Show details".

const SWITCHES: Array<{ key: keyof CalendarPrefs; label: string; hint: string }> = [
  { key: 'visits', label: 'Doctor visits', hint: 'Time and practice address of the visits you booked in Womanie.' },
  { key: 'period', label: 'Predicted period', hint: 'The next 3 periods as on Home. Only in the cycle and trying-to-conceive stages.' },
  { key: 'fertile', label: 'Fertile window', hint: 'The predicted fertile days. Only in the cycle and trying-to-conceive stages. Not a method of contraception.' },
  { key: 'checkups', label: 'Check-ups and vaccinations', hint: 'Screenings due again (menopause), vaccination windows in pregnancy, baby vaccination ages.' },
  { key: 'pill', label: 'Pill packs', hint: 'New pack and pill-free days, from the pack start on your contraception card.' },
];

type View =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; feed: FeedState };

export default function CalendarFeedSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const feed = await loadFeed();
      setView({ kind: 'ready', feed });
      setToken(feed.enabled ? readStoredToken(user.id) : null);
    } catch {
      setView({ kind: 'failed' });
    }
  }, [user]);
  useEffect(() => { void load(); }, [load]);

  if (!user) return null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) {
      toast({ variant: 'destructive', title: 'Could not change your calendar', description: errorMessage(e, 'Please try again.') });
    } finally { setBusy(false); }
  };

  const makeLink = (action: 'enable' | 'reset') => run(async () => {
    const r = await newFeedLink(action);
    if (!r.available || !r.token) { setView({ kind: 'ready', feed: { ...r, available: false } }); return; }
    storeToken(user.id, r.token);
    setToken(r.token);
    setView({ kind: 'ready', feed: { available: true, enabled: true, prefs: r.prefs, last_fetched_at: null } });
    toast({ title: action === 'reset' ? 'New calendar link made' : 'Calendar sync is on', description: 'Now add it to your calendar app below.' });
  });

  const reset = async () => {
    if (!(await confirm({
      title: 'Make a new link?',
      description: 'Calendars that use the old link stop updating and keep showing old events until you remove that subscription. Add the new link to every calendar you want to keep.',
      confirmLabel: 'Make new link',
      cancelLabel: 'Keep the current link',
      destructive: true,
    }))) return;
    await makeLink('reset');
  };

  const turnOff = async () => {
    if (!(await confirm({
      title: 'Turn off calendar sync?',
      description: 'The link stops working at once. Events already in your calendar app stay there until you remove the Womanie calendar in that app. Your choices below are kept.',
      confirmLabel: 'Turn off',
      cancelLabel: 'Keep it on',
      destructive: true,
    }))) return;
    await run(async () => {
      const feed = await turnOffFeed();
      storeToken(user.id, null);
      setToken(null);
      setView({ kind: 'ready', feed });
      toast({ title: 'Calendar sync is off' });
    });
  };

  const toggle = (key: keyof CalendarPrefs, value: boolean) => {
    if (view.kind !== 'ready') return;
    const before = view.feed;
    setView({ kind: 'ready', feed: { ...before, prefs: { ...before.prefs, [key]: value } } });
    void run(async () => {
      try {
        const feed = await saveFeedPrefs({ [key]: value });
        setView({ kind: 'ready', feed });
      } catch (e) {
        setView({ kind: 'ready', feed: before });
        throw e;
      }
    });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Link copied', description: 'Paste it where your calendar app asks for a calendar URL.' });
    } catch {
      toast({ title: 'Select the link and copy it', description: 'This browser did not allow copying.' });
    }
  };

  const links = token ? feedLinks(window.location.origin, token) : null;
  const prefs = view.kind === 'ready' ? view.feed.prefs : DEFAULT_CALENDAR_PREFS;

  return (
    <>
      {confirmDialog}
      <Card data-testid="calendar-feed">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
            Your calendar
          </CardTitle>
          <CardDescription>
            See your visits and reminders in the calendar you already use: Apple, Google, Outlook or another app. It updates by itself, every few hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {view.kind === 'loading' && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />}
          {view.kind === 'failed' && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">We couldn't load your calendar settings.</p>
              <Button variant="outline" size="sm" onClick={() => { setView({ kind: 'loading' }); void load(); }}>Try again</Button>
            </div>
          )}
          {view.kind === 'ready' && !view.feed.available && (
            <p className="text-sm text-muted-foreground" data-testid="calendar-feed-unavailable">
              Calendar sync is not available yet. Please check back soon. Until then, use "Add to calendar" on each visit in Visits.
            </p>
          )}
          {view.kind === 'ready' && view.feed.available && !view.feed.enabled && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Womanie makes a private link only for you. Your calendar app reads it; nobody else can see it unless you share the link.
              </p>
              <Button onClick={() => makeLink('enable')} disabled={busy} className="gap-2" data-testid="calendar-feed-enable">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
                Turn on calendar sync
              </Button>
            </div>
          )}
          {view.kind === 'ready' && view.feed.available && view.feed.enabled && (
            <div className="space-y-4">
              {links ? (
                <div className="space-y-3" data-testid="calendar-feed-links">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Button asChild variant="outline"><a href={links.webcal}>Apple Calendar</a></Button>
                    <Button asChild variant="outline"><a href={links.google} target="_blank" rel="noopener noreferrer">Google Calendar</a></Button>
                    <Button variant="outline" className="gap-2" onClick={() => copy(links.https)}><Copy className="h-4 w-4" />Outlook and others</Button>
                  </div>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    <li><span className="font-medium text-foreground">iPhone, iPad, Mac:</span> tap Apple Calendar, then Subscribe.</li>
                    <li><span className="font-medium text-foreground">Google Calendar:</span> opens Google Calendar on the web; tap Add. It then shows in the Google Calendar app too. Google can take up to a day to show changes.</li>
                    <li><span className="font-medium text-foreground">Outlook and other apps:</span> copy the link, then in Outlook choose Add calendar, Subscribe from web, and paste it.</li>
                  </ul>
                  <div className="space-y-1">
                    <Label htmlFor="calendar-feed-url" className="text-xs">Your private link</Label>
                    <Input id="calendar-feed-url" readOnly value={links.https} onFocus={e => e.currentTarget.select()} className="text-xs" />
                    <p className="text-[11px] text-muted-foreground">Anyone with this link can see these events. Don't share it. If it got out, make a new link below.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2" data-testid="calendar-feed-hidden">
                  <p className="text-sm text-muted-foreground">
                    Calendar sync is on. For your safety the link is only shown on the device where it was made. To add it to another calendar here, make a new link (calendars using the old one then stop updating).
                  </p>
                  <Button variant="outline" size="sm" onClick={reset} disabled={busy}>Make a new link</Button>
                </div>
              )}
              {view.feed.last_fetched_at && (
                <p className="text-xs text-muted-foreground">
                  Last read by a calendar {formatDistanceToNowStrict(new Date(view.feed.last_fetched_at))} ago.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {view.kind === 'ready' && view.feed.available && (
        <Card data-testid="calendar-feed-choices">
          <CardHeader>
            <CardTitle className="text-base">What goes in your calendar</CardTitle>
            <CardDescription>
              Dates come from the same calculations as Home. Lab results and diagnoses are never put in your calendar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {SWITCHES.map((s, i) => (
              <div key={s.key}>
                {i > 0 && <Separator className="mb-4" />}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor={`calendar-${s.key}`}>{s.label}</Label>
                    <p className="text-sm text-muted-foreground">{s.hint}</p>
                  </div>
                  <Switch id={`calendar-${s.key}`} checked={prefs[s.key]} disabled={busy} onCheckedChange={v => toggle(s.key, v)} />
                </div>
              </div>
            ))}
            <Separator />
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="calendar-details">Show details in titles</Label>
                <p className="text-sm text-muted-foreground">
                  Off: events read "Womanie: appointment" or "Womanie: reminder", so a glance at your calendar or lock screen reveals nothing. On: "Period expected", "Visit with Dr ...".
                </p>
              </div>
              <Switch id="calendar-details" checked={prefs.details} disabled={busy} onCheckedChange={v => toggle('details', v)} />
            </div>
            {view.feed.enabled && (
              <>
                <Separator />
                <div className="flex flex-wrap gap-2">
                  {links && <Button variant="outline" size="sm" onClick={reset} disabled={busy}>Reset link</Button>}
                  <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={turnOff} disabled={busy} data-testid="calendar-feed-off">
                    Turn off
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Changes reach your calendar the next time it checks, usually within a few hours.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
