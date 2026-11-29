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
    id: 'modal',
    title: 'Modal',
    hint: 'GPU chat endpoint',
    hasUrl: true,
    hasModel: true,
    urlPlaceholder: 'https://your-app.modal.run',
    modelPlaceholder: 'Qwen/Qwen3-0.6B',
  },
  {
    id: 'gemini',
    title: 'Gemini',
    hint: 'Specialist engine and verifier',
    hasUrl: false,
    hasModel: false,
    urlPlaceholder: '',
    modelPlaceholder: '',
  },
  {
    id: 'router',
    title: 'Router',
    hint: 'OpenAI-compatible router for chat and verifier',
    hasUrl: true,
    hasModel: true,
    urlPlaceholder: 'https://router.example.com/v1',
    modelPlaceholder: 'gpt-4o-mini',
  },
];
