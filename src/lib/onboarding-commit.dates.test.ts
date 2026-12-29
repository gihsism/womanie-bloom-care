import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

// The onboarding date pickers hand back LOCAL midnight. Saving them with
// toISOString() stored the day before for anyone east of UTC (Zürich):
// a last period on 20 Nov became 19 Nov in period_tracking.
const upserts: { table: string; row: Record<string, unknown> }[] = [];
const failing = new Set<string>();
vi.mock('@/integrations/db/client', () => ({
  db: { from: (table: string) => ({ upsert: async (row: Record<string, unknown>) => { upserts.push({ table, row }); return { error: failing.has(table) ? new Error('HTTP 500') : null }; } }) },
}));
vi.mock('@/lib/account-data', () => ({ pushAccountData: () => {} }));

import { commitOnboarding, localYmd } from './onboarding-commit';
import type { OnboardingData } from '@/contexts/OnboardingContext';

const tz = process.env.TZ;
beforeAll(() => { process.env.TZ = 'Europe/Zurich'; });
afterAll(() => { process.env.TZ = tz; });

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });

describe('onboarding saves the calendar day that was picked', () => {
  it('localYmd keeps the local day', () => {
    expect(localYmd(new Date(2026, 10, 20))).toBe('2026-11-20');
    // As it comes back from the onboarding cache (JSON in localStorage).
    expect(localYmd(JSON.parse(JSON.stringify(new Date(2026, 0, 1))))).toBe('2026-01-01');
  });

  it('last period, due date, birth date and date of birth are not shifted a day back', async () => {
    const data = {
      basicInfo: { dateOfBirth: new Date(1993, 3, 12), height: 168, heightUnit: 'cm', weight: 60, weightUnit: 'kg', bloodType: '' },
      lifeStage: { stage: 'regular-cycle' },
      regularCycle: { lastPeriodStart: new Date(2026, 10, 20), averageCycleLength: 29, mainFocus: 'general' },
      postpartum: { birthDate: new Date(2026, 9, 3), mainConcerns: [] },
      currentStep: 4,
    } as unknown as OnboardingData;
    await commitOnboarding({ id: 'u1' }, data);
    expect(upserts.find((u) => u.table === 'period_tracking')?.row.period_start_date).toBe('2026-11-20');
    expect(store.get('womanie_postpartum_birth_u1')).toBe('2026-10-03');
    expect(JSON.parse(store.get('womanie_basic_info_u1')!).dateOfBirth).toBe('1993-04-12');

    upserts.length = 0;
    await commitOnboarding({ id: 'u1' }, { ...data, lifeStage: { stage: 'pregnant' }, pregnancy: { dateType: 'dueDate', dueDate: new Date(2027, 1, 14) } } as unknown as OnboardingData);
    expect(upserts.find((u) => u.table === 'profiles')?.row.pregnancy_due_date).toBe('2027-02-14');
  });

  it('a date of birth in the future (saved before sign-up refused it) is not saved; the rest is', async () => {
    store.clear();
    const next = new Date();
    const future = new Date(next.getFullYear() + 1, 0, 15);
    const base = { lifeStage: { stage: '' }, currentStep: 4 };
    await commitOnboarding({ id: 'u2' }, { ...base, basicInfo: { dateOfBirth: future, height: 168, heightUnit: 'cm', weight: 60, weightUnit: 'kg', bloodType: '' } } as unknown as OnboardingData);
    const saved = JSON.parse(store.get('womanie_basic_info_u2')!);
    expect(saved.dateOfBirth).toBeNull();
    expect(saved.heightCm).toBe(168);

    // Only a future date of birth and nothing else: nothing is written.
    await commitOnboarding({ id: 'u3' }, { ...base, basicInfo: { dateOfBirth: future, height: 0, heightUnit: 'cm', weight: 0, weightUnit: 'kg', bloodType: '' } } as unknown as OnboardingData);
    expect(store.has('womanie_basic_info_u3')).toBe(false);
  });

  it('height in ft/in and weight in lbs are saved as Me > Profile shows them: whole cm, kg to one decimal (QA 2026-12-24)', async () => {
    store.clear();
    // What BasicInformation hands over for 5 ft 5 in and 143 lbs.
    const height = 5 * 30.48 + 5 * 2.54;
    await commitOnboarding({ id: 'u4' }, { lifeStage: { stage: '' }, currentStep: 4, basicInfo: { dateOfBirth: undefined, height, heightUnit: 'ft', heightFeet: 5, heightInches: 5, weight: 143, weightUnit: 'lbs', bloodType: '' } } as unknown as OnboardingData);
    const saved = JSON.parse(store.get('womanie_basic_info_u4')!);
    expect(saved.heightCm).toBe(165);
    expect(saved.weightKg).toBe(64.9);
  });

  it('reports a failed save of her stage or last period (the db client returns { error }, it does not throw)', async () => {
    const data = { basicInfo: { dateOfBirth: undefined, height: 0, heightUnit: 'cm', weight: 0, weightUnit: 'kg', bloodType: '' }, lifeStage: { stage: 'regular-cycle' }, regularCycle: { lastPeriodStart: new Date(2026, 10, 20), averageCycleLength: 29, mainFocus: 'general' }, currentStep: 4 } as unknown as OnboardingData;
    expect(await commitOnboarding({ id: 'u5' }, data)).toBe(true);
    failing.add('profiles');
    expect(await commitOnboarding({ id: 'u5' }, data)).toBe(false);
    failing.clear(); failing.add('period_tracking');
    expect(await commitOnboarding({ id: 'u5' }, data)).toBe(false);
    failing.clear();
  });
});
