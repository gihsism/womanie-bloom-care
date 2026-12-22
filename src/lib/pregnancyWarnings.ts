// "When to get help straight away" in pregnancy: one list instead of signs
// scattered over the kick counter and the blood-pressure card. Pure data,
// unit-tested; the card is PregnancyWarningSignsCard.
//
// Source: NHS "Pregnancy symptoms you need to get help for" (read
// 2026-12-07): bleeding, a change in the baby's movements, fluid leaking,
// fever (38°C or more), sudden vision problems, severe headache, sudden
// swelling of face / hands / feet, sudden breathlessness or chest pain,
// severe pain, itchy skin (intrahepatic cholestasis), severe vomiting;
// "call 999 [Switzerland: 144] for any life-threatening emergency". Who to
// call follows Swiss practice: before about 12 weeks the gynaecologist or
// a hospital emergency department, later the maternity unit (Gebärsaal /
// salle d'accouchement) of the hospital or birth centre, day or night.
//
// Before about 12 weeks the card also shows the early-pregnancy signs
// (ectopic pregnancy, miscarriage): lib/earlyPregnancyFlags.ts (QA
// 2026-12-22, after medical review).

export interface WarningSign { id: string; text: string; why?: string }

// Sudden breathlessness and chest pain moved from this list to the 144
// line above it (lib/helpNumbers PREGNANCY_144_LINE; cross-stage QA
// 2026-12-22: IVF, early pregnancy and after the birth send them to 144,
// NHS Pulmonary embolism "Call 999 or go to A&E").

/** Call now, day or night: maternity unit (or gynaecologist / emergency department before ~12 weeks). */
export const CALL_NOW: WarningSign[] = [
  { id: 'bleeding', text: 'Bleeding from the vagina' },
  { id: 'movements', text: 'Your baby moving less, or differently from usual', why: 'Usually felt from 16 to 24 weeks. Do not wait until the next day.' },
  { id: 'fluid', text: 'Fluid leaking from the vagina, or your waters breaking before 37 weeks' },
  { id: 'pre-eclampsia', text: 'A severe headache, blurred vision or flashing lights, or sudden swelling of your face, hands or feet', why: 'Possible signs of pre-eclampsia.' },
  { id: 'pain', text: 'Severe or lasting pain in your tummy, or under your ribs' },
  { id: 'fever', text: 'A temperature of 38°C or more, or shivering' },
];

/** The same day: midwife, gynaecologist or maternity unit. */
export const SAME_DAY: WarningSign[] = [
  { id: 'itching', text: 'Itching, especially on your hands and feet', why: 'Can be a liver condition of pregnancy (cholestasis) that needs a blood test.' },
  { id: 'vomiting', text: 'Being sick so often that you cannot keep fluids down' },
];

export const whoToCall = (week: number | null): string =>
  week !== null && week < 12
    ? 'Before about 12 weeks: your gynaecologist, or a hospital emergency department out of hours.'
    : 'Call the maternity unit (labour ward) of the hospital or birth centre where you plan to give birth: they answer day and night. Or your midwife or gynaecologist.';

export const maternityKey = (uid: string) => `womanie_maternity_phone_${uid}`;

/** A phone number she can tap to call: digits, spaces, +, (, ), -, /, 6-20 digits. */
export function cleanPhone(v: string): string | null {
  const t = v.trim();
  if (!/^[+\d][\d\s()\-/]*$/.test(t)) return null;
  const digits = t.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 20 ? t : null;
}
