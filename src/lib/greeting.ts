// Night hours (a 3 am feed, a sleepless night) get a plain "Hello":
// "Good morning" at 4 am reads wrong, and so does "Good evening".
export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  if (hour >= 18 && hour < 22) return 'Good evening';
  return 'Hello';
}
