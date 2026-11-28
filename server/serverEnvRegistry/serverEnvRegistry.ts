import type { ServerEnvKeyAttempt, ServerEnvMaskedEntry } from '../serverTypes/serverTypes.ts';
import { validateRouterUrl } from '../validateRouterUrl/validateRouterUrl.ts';

const PRESET_ENV_VARS = [
  'MODAL_API_KEYS',
  'MODAL_API_URL',
  'MODAL_MODEL',
  'GEMINI_API_KEY',
  'VERIFIER_ROUTER_URL',
  'VERIFIER_API_KEY',
  'VERIFIER_MODEL',
];

const BLOCKED_ENV_VARS = new Set([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'PWD', 'OLDPWD',
  'NODE_ENV', 'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'LD_PRELOAD',
  'LD_LIBRARY_PATH', 'DYLD_INSERT_LIBRARIES', 'PORT', 'HOST', 'HOSTNAME',
  'TMPDIR', 'TEMP', 'TMP', 'TZ', 'TERM', 'HTTPS_PROXY', 'HTTP_PROXY',
  'ALL_PROXY', 'NO_PROXY', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
]);

const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;
const customEnvNames = new Set<string>();
const keyRings = new Map<string, { nextIndex: number; lastUsedSlot: number | null }>();

function normalizeEnvName(rawName: string): string {
  const name = rawName.trim().toUpperCase();
  if (!ENV_NAME_PATTERN.test(name)) {
    throw new Error('Variable name must be 2–64 uppercase letters, numbers, or underscores (start with A–Z).');
  }
  if (BLOCKED_ENV_VARS.has(name)) {
    throw new Error(`System variable ${name} is protected and cannot be modified.`);
  }
  return name;
}

function parseValues(name: string): string[] {
  const raw = process.env[name] ?? '';
  return raw.split(',').map((v) => v.trim()).filter(Boolean);
}

function maskValues(parts: string[]): string {
  if (parts.length === 0) return '';
  const last = parts[parts.length - 1];
  const tail = last.length > 4 ? last.slice(-4) : '';
  return parts.length > 1 ? `••••${tail} (${parts.length} keys)` : `••••${tail}`;
}

function buildMaskedEntries(): ServerEnvMaskedEntry[] {
  const names = [...PRESET_ENV_VARS, ...Array.from(customEnvNames).sort()];
  return names.map((name) => {
    const parts = parseValues(name);
    const count = parts.length;
    const ring = keyRings.get(name);
    const nextSlot = count > 0 ? (((ring?.nextIndex ?? 0) % count) + count) % count + 1 : 1;
    const lastUsedSlot =
      ring?.lastUsedSlot && ring.lastUsedSlot <= count ? ring.lastUsedSlot : null;

    return {
      name,
      isPreset: PRESET_ENV_VARS.includes(name),
      isSet: count > 0,
      keyCount: count,
      maskedPreview: maskValues(parts),
      nextSlot,
      lastUsedSlot,
    };
  });
}

export function manageServerEnv(
  op:
    | { mode: 'list' }
    | { mode: 'set'; name: string; value: string }
    | { mode: 'clear'; name: string }
    | { mode: 'acquireKeys'; name: string }
    | { mode: 'commitKey'; name: string; usedIndex: number }
): {
  entries: ServerEnvMaskedEntry[];
  attempts: ServerEnvKeyAttempt[];
  nextSlot: number;
  lastUsedSlot: number | null;
} {
  if (op.mode === 'list') {
    return { entries: buildMaskedEntries(), attempts: [], nextSlot: 1, lastUsedSlot: null };
  }

  if (op.mode === 'set') {
    const name = normalizeEnvName(op.name);
    const parts = op.value.split(',').map((v) => v.trim()).filter(Boolean);
    if (parts.length === 0) throw new Error('Provide at least one non-empty value.');

    const normalized = parts.join(',');
    if (name === 'MODAL_API_URL' || name === 'VERIFIER_ROUTER_URL') {
      if (parts.length > 1) throw new Error(`${name} must be a single URL.`);
      validateRouterUrl(normalized, name);
    }

    process.env[name] = normalized;
    if (!PRESET_ENV_VARS.includes(name)) customEnvNames.add(name);
    keyRings.set(name, { nextIndex: 0, lastUsedSlot: null });
    return { entries: buildMaskedEntries(), attempts: [], nextSlot: 1, lastUsedSlot: null };
  }

  if (op.mode === 'clear') {
    const name = normalizeEnvName(op.name);
    delete process.env[name];
    customEnvNames.delete(name);
    keyRings.delete(name);
    return { entries: buildMaskedEntries(), attempts: [], nextSlot: 1, lastUsedSlot: null };
  }

  const parts = parseValues(op.name);
  const count = parts.length;
  if (count === 0) {
    keyRings.delete(op.name);
    return { entries: [], attempts: [], nextSlot: 1, lastUsedSlot: null };
  }

  const prev = keyRings.get(op.name) ?? { nextIndex: 0, lastUsedSlot: null };
  if (op.mode === 'commitKey') {
    const committed = ((op.usedIndex % count) + count) % count;
    const nextIndex = (committed + 1) % count;
    keyRings.set(op.name, { nextIndex, lastUsedSlot: committed + 1 });
    return { entries: [], attempts: [], nextSlot: nextIndex + 1, lastUsedSlot: committed + 1 };
  }

  const normalizedNext = ((prev.nextIndex % count) + count) % count;
  const attempts: ServerEnvKeyAttempt[] = [];
  for (let offset = 0; offset < count; offset++) {
    const index = (normalizedNext + offset) % count;
    attempts.push({ index, slot: index + 1, key: parts[index] });
  }
  const nextIndex = (normalizedNext + 1) % count;
  keyRings.set(op.name, { nextIndex, lastUsedSlot: prev.lastUsedSlot });
  return { entries: [], attempts, nextSlot: nextIndex + 1, lastUsedSlot: prev.lastUsedSlot };
}
