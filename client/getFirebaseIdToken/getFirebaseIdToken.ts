import { getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';

export async function getFirebaseIdToken(): Promise<string | null> {
  const apps = getApps();
  if (apps.length === 0) return null;
  const user = getAuth(apps[0]).currentUser;
  if (!user) return null;
  return user.getIdToken();
}
