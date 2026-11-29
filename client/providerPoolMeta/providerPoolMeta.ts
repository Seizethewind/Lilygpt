import type { ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';

export interface ProviderMeta {
  id: ProviderId;
  title: string;
  hint: string;
  hasUrl: boolean;
  hasModel: boolean;
  urlPlaceholder: string;
  modelPlaceholder: string;
}

export const PROVIDER_META: ProviderMeta[] = [
  {
    id: 'router',
    title: 'Router (main)',
    hint: 'Chat, documents, Gmail and Drive',
    hasUrl: true,
    hasModel: true,
    urlPlaceholder: 'https://router.example.com/v1',
    modelPlaceholder: 'gpt-4o-mini',
  },
  {
    id: 'verifier',
    title: 'Router (verify)',
    hint: 'Fact-check verifier; uses the main router when empty',
    hasUrl: true,
    hasModel: true,
    urlPlaceholder: 'https://router.example.com/v1',
    modelPlaceholder: 'gpt-4o-mini',
  },
  {
    id: 'gemini',
    title: 'Gemini',
    hint: 'Final fallback after every router key fails',
    hasUrl: false,
    hasModel: false,
    urlPlaceholder: '',
    modelPlaceholder: '',
  },
];
