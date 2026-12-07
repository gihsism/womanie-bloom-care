// Home's cervical screening and breast-awareness rows, loaded after first
// paint by useTodaySignals (dynamic import) to keep Home's first download
// small. Reads the two cards' account-synced device keys.
import { cervicalDueForHome, cervicalKey, parseTests } from './cervicalScreening';
import { breastCheckDue, breastKey, parsePrefs } from './breastAwareness';
import type { TodaySignals } from './todayItems';

function ageFrom(dob: string | null | undefined, now: Date): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [y, m, d] = dob.slice(0, 10).split('-').map(Number);
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age > 0 && age < 130 ? age : null;
}

export function homeScreeningRows(
  uid: string,
  mode: string,
  lastPeriodStart: string | null,
  read: <T>(key: string) => T | null,
  now = new Date(),
): Pick<TodaySignals, 'cervicalDue' | 'breastCheck'> {
  const info = read<{ dateOfBirth?: string | null }>(`womanie_basic_info_${uid}`);
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return {
    cervicalDue: cervicalDueForHome(parseTests(read<unknown>(cervicalKey(uid))), ageFrom(info?.dateOfBirth, now), mode, now),
    breastCheck: breastCheckDue(parsePrefs(read<unknown>(breastKey(uid))), mode, lastPeriodStart, todayIso),
  };
}
