import type { ProviderId } from '../providerPoolTypes/providerPoolTypes.ts';

export interface ProviderMeta {
  id: ProviderId;
  title: string;
  hint: string;
  hasUrl: boolean;
  hasModel: boolean;
  keyRequired?: boolean;
  keyLabel?: string;
  keyPlaceholder?: string;
  urlLabel?: string;
  urlPlaceholder: string;
  modelLabel?: string;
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
  {
    id: 'mcp',
    title: 'External MCP',
    hint: 'Remote MCP servers (Streamable HTTP + secret Bearer token)',
    hasUrl: true,
    hasModel: true,
    keyRequired: false,
    keyLabel: 'Bearer token (optional)',
    keyPlaceholder: 'Paste MCP_AUTH_TOKEN',
    urlLabel: 'MCP Endpoint URL',
    urlPlaceholder: 'https://your-mcp.workers.dev/mcp',
    modelLabel: 'Tool filter (optional)',
    modelPlaceholder: 'uma_,lily_ (blank = all tools)',
  },
];
