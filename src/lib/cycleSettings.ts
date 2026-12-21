// Cycle Settings "Save" (CycleCalendar), split out so a failed save is
// unit-tested. The db client returns { error } rather than throwing: it was
// never read, so a failed save still said "Settings saved" and the new
// length was applied on screen (QA 2026-12-21).

interface UpdateChain {
  update(values: { cycle_length: number }): { eq(col: string, v: string): { eq(col: string, v: string): PromiseLike<{ error: unknown }> } };
}
export interface CycleLengthDb { from(table: 'period_tracking'): UpdateChain }

/** Store her cycle length on her latest period row; false when the save failed. */
export async function saveCycleLength(db: CycleLengthDb, userId: string, periodStart: string, cycleLength: number): Promise<boolean> {
  try {
    const { error } = await db.from('period_tracking').update({ cycle_length: cycleLength }).eq('user_id', userId).eq('period_start_date', periodStart);
    if (error) { console.error('Error updating cycle length:', error); return false; }
    return true;
  } catch (error) {
    console.error('Error updating cycle length:', error);
    return false;
  }
}

/** What Save does after the write: apply + "Settings saved", or keep the dialog open + "Could not save". */
export function cycleSettingsSaveOutcome(saved: boolean, cycleLength: number, periodLength: number) {
  return saved
    ? { apply: true as const, toast: { title: 'Settings saved', description: `Cycle: ${cycleLength} days, Period: ${periodLength} days` } }
    : { apply: false as const, toast: { title: 'Could not save', description: 'Your cycle length was not saved. Check your connection and try again.', variant: 'destructive' as const } };
}
