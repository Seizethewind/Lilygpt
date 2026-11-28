export function verifyMinimumAge(
  dobValue: string,
  minimumAge = 13
): { valid: boolean; allowed: boolean; age: number | null; reason?: string } {
  const trimmed = dobValue.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { valid: false, allowed: false, age: null, reason: 'Enter a valid birth date.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  const now = new Date();

  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day ||
    year < 1900 ||
    birthDate.getTime() > now.getTime()
  ) {
    return { valid: false, allowed: false, age: null, reason: 'Enter a valid past birth date.' };
  }

  let age = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = now.getUTCDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }

  if (age < minimumAge) {
    return {
      valid: true,
      allowed: false,
      age,
      reason: `Users under ${minimumAge} cannot access this app.`,
    };
  }

  return { valid: true, allowed: true, age };
}
