export interface ModalKeyAttempt {
  index: number;
  slot: number;
  key: string;
}

export interface ModalKeyStatus {
  keyCount: number;
  nextSlot: number;
  lastUsedSlot: number | null;
}

let nextRotationIndex = 0;
let lastUsedSlot: number | null = null;

function parseConfiguredModalKeys(): string[] {
  const raw = process.env.MODAL_API_KEYS ?? '';
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function manageModalKeyRing(
  action: { mode: 'status' } | { mode: 'acquire' } | { mode: 'commit'; usedIndex: number },
  keysOverride?: string[]
): {
  status: ModalKeyStatus;
  attempts: ModalKeyAttempt[];
} {
  const keys = keysOverride ?? parseConfiguredModalKeys();
  const count = keys.length;

  if (count === 0) {
    nextRotationIndex = 0;
    lastUsedSlot = null;
    return {
      status: { keyCount: 0, nextSlot: 1, lastUsedSlot: null },
      attempts: [],
    };
  }

  const normalizedNext = ((nextRotationIndex % count) + count) % count;

  if (action.mode === 'status') {
    return {
      status: {
        keyCount: count,
        nextSlot: normalizedNext + 1,
        lastUsedSlot: lastUsedSlot !== null && lastUsedSlot <= count ? lastUsedSlot : null,
      },
      attempts: [],
    };
  }

  if (action.mode === 'commit') {
    const committedIndex = ((action.usedIndex % count) + count) % count;
    lastUsedSlot = committedIndex + 1;
    nextRotationIndex = (committedIndex + 1) % count;
    return {
      status: {
        keyCount: count,
        nextSlot: nextRotationIndex + 1,
        lastUsedSlot,
      },
      attempts: [],
    };
  }

  const attempts: ModalKeyAttempt[] = [];
  for (let offset = 0; offset < count; offset++) {
    const index = (normalizedNext + offset) % count;
    attempts.push({
      index,
      slot: index + 1,
      key: keys[index],
    });
  }

  // Advance pointer immediately so subsequent concurrent or sequential calls rotate cleanly.
  nextRotationIndex = (normalizedNext + 1) % count;

  return {
    status: {
      keyCount: count,
      nextSlot: nextRotationIndex + 1,
      lastUsedSlot,
    },
    attempts,
  };
}
