import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { differenceInCalendarDays, format } from 'date-fns';
import { db } from '@/integrations/db/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import type { LifeStage } from '@/components/dashboard/DashboardHeader';
import { normalizeLifeStage } from '@/lib/lifeStage';
import { onHealthDataChange } from '@/lib/data-events';

// The profile + period facts that Home and the stage page (/dashboard/stage)
// both need, and the handlers the stage trackers call to save them. Moved
// out of PatientDashboard unchanged so the two pages read and write the same
// columns in the same way. Never rewrites the stored life_stage except
// through the explicit switchToPostpartum action (as before).

export interface StageProfile {
  full_name?: string;
  life_stage?: string;
  pregnancy_due_date?: string | null;
  ivf_start_date?: string | null;
  ivf_phase?: string | null;
}

export interface PeriodData {
  lastPeriodStart: Date;
  cycleLength: number;
}

/**
 * A stored calendar date ('YYYY-MM-DD', or an ISO timestamp at UTC midnight)
 * as LOCAL midnight of that same day. new Date('2027-01-24') is UTC midnight,
 * which west of UTC (New York) is still the 23rd: the due date, last period
 * and IVF start then sat a day early (one day further along, a period shown
 * "late" a day too soon).
 */
/**
 * The cycle length stored on her last period row. A row without one (or
 * with an unreadable value) made Home crash ("Invalid time value") and the
 * hero loop over an empty step: fall back to 28, as the stage page does.
 */
export function storedCycleLength(raw: unknown): number {
  const n = Number(raw);
  return raw != null && raw !== '' && Number.isFinite(n) && n >= 15 && n <= 90 ? Math.round(n) : 28;
}

export function localDay(raw: string | Date | null | undefined): Date | null {
  if (raw == null || raw === '') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw instanceof Date ? raw.toISOString() : String(raw));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * period_tracking.cycle_length as a usable number of days. The column can be
 * null (or out of range) on older rows; Home and the stage page step through
 * cycles with it, and a null or 0 there froze the stage page in an endless
 * loop (FertilityForecast) and crashed the cycle dial. Same 15-60 day bounds
 * as the push reminders (api/_lib/push-schedule.ts); otherwise 28.
 */
export function usableCycleLength(raw: unknown): number {
  const n = Number(raw);
  return raw != null && Number.isFinite(n) && n >= 15 && n <= 60 ? Math.round(n) : 28;
}

/**
 * Completed weeks of pregnancy: (280 - (due date - today)) / 7 in calendar
 * days (ACOG reVITALize). It subtracted milliseconds, so with one DST change
 * between the last period and the due date the week turned over an hour
 * off midnight (QA 2026-12-21).
 */
export function weeksPregnantFrom(dueDate: Date | null, now = Date.now()): number | null {
  if (!dueDate) return null;
  return Math.max(0, Math.floor((280 - differenceInCalendarDays(dueDate, now)) / 7));
}

export function useStageProfile() {
  const { user } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const [profile, setProfile] = useState<StageProfile | null>(null);
  const [selectedMode, setSelectedMode] = useState<LifeStage | null>(null);
  const [periodData, setPeriodData] = useState<PeriodData | null>(null);
  const [pregnancyDueDate, setPregnancyDueDate] = useState<Date | null>(null);
  const [ivfStartDate, setIvfStartDate] = useState<Date | null>(null);
  const [ivfPhase, setIvfPhase] = useState<string | null>(null);
  // The db client never throws: a failed read (offline, dead zone) comes
  // back as `error`. Home and the stage page then say "couldn't load"
  // instead of "Log your last period to start tracking" or another stage's
  // page (QA 2026-12-10: offline, a pregnant user saw period tracking).
  const [profileFailed, setProfileFailed] = useState(false);
  const [periodFailed, setPeriodFailed] = useState(false);

  const loadPeriodData = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await db
        .from('period_tracking')
        .select('*')
        .eq('user_id', user.id)
        .order('period_start_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setPeriodFailed(false);
      if (data) {
        setPeriodData({ lastPeriodStart: localDay(data.period_start_date) ?? new Date(data.period_start_date), cycleLength: storedCycleLength(data.cycle_length) });
      } else {
        // No period data yet — leave as null so CycleCalendar shows empty state
        setPeriodData(null);
      }
    } catch (error) {
      console.error('Error loading period data:', error);
      setPeriodFailed(true);
    }
  }, [user]);

  // Again whenever a period is logged, edited or removed (Home's Log
  // sheet, the calendar): the "Period N days late?" row and card read it.
  useEffect(() => {
    loadPeriodData();
    return onHealthDataChange(loadPeriodData);
  }, [loadPeriodData]);

  const fetchProfile = useCallback(async (userId: string) => {
    try {
      const { data: existing, error } = await db
        .from('profiles')
        .select('full_name, life_stage, pregnancy_due_date, ivf_start_date, ivf_phase')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;

      // Auto-create profile if it doesn't exist. `data` is reassigned in
      // that branch, so it must be `let` (see 9a31240).
      let data = existing;
      if (!data) {
        const userName = user?.user_metadata?.full_name || null;
        await db.from('profiles').insert({ id: userId, full_name: userName, life_stage: 'menstrual-cycle' });
        data = { full_name: userName, life_stage: 'menstrual-cycle', pregnancy_due_date: null, ivf_start_date: null, ivf_phase: null };
      }

      setProfileFailed(false);
      setProfile(data);
      setSelectedMode(normalizeLifeStage(data?.life_stage));
      if (data?.pregnancy_due_date) setPregnancyDueDate(localDay(data.pregnancy_due_date));
      if (data?.ivf_start_date) setIvfStartDate(localDay(data.ivf_start_date));
      if (data?.ivf_phase) setIvfPhase(data.ivf_phase);
    } catch (error) {
      console.error('Error fetching profile:', error);
      // Keep the stage already on screen; never guess one (it was
      // 'menstrual-cycle' for everyone, whatever her stage).
      setProfileFailed(true);
    }
  }, [user]);

  // Fetch profile when user is available or when navigating back to the page
  useEffect(() => {
    if (user) fetchProfile(user.id);
  }, [user, location.key, fetchProfile]);

  const retry = useCallback(() => {
    if (!user) return;
    void fetchProfile(user.id);
    void loadPeriodData();
  }, [user, fetchProfile, loadPeriodData]);

  // Back online: load again by itself.
  useEffect(() => {
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [retry]);

  // The db client never throws: a failed save comes back as `error`. On a
  // failure the screen goes back to what was saved before and she is told.
  const saveFailed = (title: string) =>
    toast({ title, description: 'Check your connection and try again.', variant: 'destructive' });

  const setPregnancyDue = async (date: Date): Promise<boolean> => {
    const previous = pregnancyDueDate;
    setPregnancyDueDate(date);
    if (!user) return false;
    const { error } = await db.from('profiles').update({ pregnancy_due_date: format(date, 'yyyy-MM-dd') }).eq('id', user.id);
    if (error) {
      console.error('Error saving due date:', error);
      setPregnancyDueDate(previous);
      saveFailed('Could not save your due date');
      return false;
    }
    return true;
  };

  const resetPregnancy = async (): Promise<boolean> => {
    const previous = pregnancyDueDate;
    setPregnancyDueDate(null);
    if (!user) return false;
    const { error } = await db.from('profiles').update({ pregnancy_due_date: null }).eq('id', user.id);
    if (error) {
      console.error('Error resetting pregnancy:', error);
      setPregnancyDueDate(previous);
      saveFailed('Could not reset pregnancy tracking');
      return false;
    }
    toast({ title: 'Pregnancy tracking reset', description: 'You can set it up again anytime.' });
    return true;
  };

  // Past-due transition: when a user is 14+ days past their due date,
  // PregnancyTracker surfaces a "did baby arrive?" prompt. Yes → life_stage
  // flips to postpartum and the pregnancy due date is cleared.
  const switchToPostpartum = async (): Promise<boolean> => {
    if (!user) return false;
    const { error } = await db.from('profiles').update({ life_stage: 'postpartum', pregnancy_due_date: null }).eq('id', user.id);
    if (error) {
      console.error('Error switching to postpartum:', error);
      toast({ title: 'Could not switch mode', description: 'Try again in a moment.', variant: 'destructive' });
      return false;
    }
    setPregnancyDueDate(null);
    setSelectedMode('postpartum');
    toast({
      title: 'Switched to after birth',
      description: "Add your baby's birth date in the recovery section to anchor recovery milestones.",
    });
    return true;
  };

  const setIVFStart = async (date: Date, phase: string) => {
    setIvfStartDate(date);
    setIvfPhase(phase);
    if (!user) return;
    try {
      await db.from('profiles').update({ ivf_start_date: format(date, 'yyyy-MM-dd'), ivf_phase: phase }).eq('id', user.id);
    } catch (error) {
      console.error('Error saving IVF data:', error);
    }
  };

  const updateIVFPhase = async (phase: string) => {
    setIvfPhase(phase);
    setIvfStartDate(new Date()); // reset phase start to today
    if (!user) return;
    try {
      await db.from('profiles').update({ ivf_phase: phase, ivf_start_date: format(new Date(), 'yyyy-MM-dd') }).eq('id', user.id);
    } catch (error) {
      console.error('Error updating IVF phase:', error);
    }
  };

  return {
    profile,
    setProfile,
    selectedMode,
    periodData,
    /** Her stage could not be loaded and none is on screen yet. */
    profileFailed: profileFailed && !selectedMode,
    /** Her last period could not be loaded (none on screen). */
    periodFailed: periodFailed && !periodData,
    retry,
    pregnancyDueDate,
    ivfStartDate,
    ivfPhase,
    weeksPregnant: weeksPregnantFrom(pregnancyDueDate),
    setPregnancyDue,
    resetPregnancy,
    switchToPostpartum,
    setIVFStart,
    updateIVFPhase,
  };
}
