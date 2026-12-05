export type ProviderId = 'router' | 'verifier' | 'gemini' | 'mcp';

export interface ProviderEntryView {
  id: string;
  label: string;
  maskedKey: string;
  url: string;
  model: string;
  source: 'stored' | 'environment';
}

export interface ProviderPoolView {
  provider: ProviderId;
  entries: ProviderEntryView[];
  nextSlot: number;
  lastUsedSlot: number | null;
}

export interface ProviderPoolsData {
  pools: ProviderPoolView[];
  persistent: boolean;
}

/** The editable form state for one entry. `apiKey` stays blank when editing to keep the saved key. */
export interface ProviderEntryDraft {
  provider: ProviderId;
  id?: string;
  label: string;
  apiKey: string;
  url: string;
  model: string;
}
