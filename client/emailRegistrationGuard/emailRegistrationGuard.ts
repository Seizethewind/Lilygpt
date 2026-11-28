const REG_HASHES_KEY = 'lilyai.regHashes.v1';

async function hashEmailSha256(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readHashSet(): string[] {
  try {
    const raw = window.localStorage.getItem(REG_HASHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function checkAndRecordEmailHash(
  op: { mode: 'exists'; email: string } | { mode: 'record'; email: string }
): Promise<boolean> {
  const hash = await hashEmailSha256(op.email);
  const existing = readHashSet();
  if (op.mode === 'exists') {
    return existing.includes(hash);
  }
  if (!existing.includes(hash)) {
    try {
      window.localStorage.setItem(REG_HASHES_KEY, JSON.stringify([...existing, hash]));
    } catch {
      // Ignore storage quota errors
    }
  }
  return true;
}
