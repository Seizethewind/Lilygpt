import type { ModalStatusInfo } from '../agentTypes/agentTypes.ts';
import { buildSecretsHeaders } from '../buildSecretsHeaders/buildSecretsHeaders.ts';

export async function fetchModalStatus(): Promise<ModalStatusInfo> {
  try {
    const response = await fetch('/api/modal/status', { headers: buildSecretsHeaders() });
    if (!response.ok) {
      return {
        configured: false,
        urlConfigured: false,
        keyCount: 0,
        nextSlot: 1,
        lastUsedSlot: null,
        model: 'Qwen/Qwen3-0.6B',
      };
    }
    return (await response.json()) as ModalStatusInfo;
  } catch {
    return {
      configured: false,
      urlConfigured: false,
      keyCount: 0,
      nextSlot: 1,
      lastUsedSlot: null,
      model: 'Qwen/Qwen3-0.6B',
    };
  }
}
