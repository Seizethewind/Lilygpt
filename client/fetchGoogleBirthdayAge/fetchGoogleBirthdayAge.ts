import { verifyMinimumAge } from '../verifyMinimumAge/verifyMinimumAge.ts';

interface PeopleBirthdayEntry {
  date?: { year?: number; month?: number; day?: number };
}

export async function fetchGoogleBirthdayAge(token: string): Promise<{
  status: 'verified' | 'under_age' | 'unavailable';
  age: number | null;
}> {
  try {
    const res = await fetch(
      'https://people.googleapis.com/v1/people/me?personFields=birthdays',
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return { status: 'unavailable', age: null };

    const data = (await res.json()) as { birthdays?: PeopleBirthdayEntry[] };
    const full = (data.birthdays ?? []).find(
      (b) => b.date?.year && b.date?.month && b.date?.day
    )?.date;

    if (!full?.year || !full.month || !full.day) {
      return { status: 'unavailable', age: null };
    }

    const iso = [
      String(full.year).padStart(4, '0'),
      String(full.month).padStart(2, '0'),
      String(full.day).padStart(2, '0'),
    ].join('-');

    const check = verifyMinimumAge(iso, 13);
    if (!check.valid) return { status: 'unavailable', age: null };
    return check.allowed
      ? { status: 'verified', age: check.age }
      : { status: 'under_age', age: check.age };
  } catch {
    return { status: 'unavailable', age: null };
  }
}
