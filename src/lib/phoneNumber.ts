// A phone number she can actually call: digits with the usual separators
// (+, spaces, dashes, dots, slashes, brackets) and at least 3 digits, so
// short emergency numbers (112, 144) pass and "abc" or an email does not.
export function looksLikePhoneNumber(raw: string): boolean {
  const s = raw.trim();
  if (!/^[+\d\s().\-/]+$/.test(s)) return false;
  return (s.match(/\d/g) ?? []).length >= 3;
}
