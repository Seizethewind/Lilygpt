import type { StoredSecrets } from '../agentTypes/agentTypes.ts';

export function createEmptySecrets(): StoredSecrets {
  return {
    modalApiUrl: '',
    modalApiKeys: [],
    modalModel: '',
    geminiApiKey: '',
    verifierRouterUrl: '',
    verifierApiKey: '',
    verifierModel: '',
  };
}
