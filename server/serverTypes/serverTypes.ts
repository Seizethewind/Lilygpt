export interface ServerAttachedDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
}

export interface ServerChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ServerGroundingSource {
  title: string;
  url: string;
}

export interface ServerTraceEvent {
  id: string;
  type: 'thinking' | 'search' | 'tool_call' | 'tool_result' | 'error';
  label: string;
  detail: string;
  status: 'running' | 'completed' | 'error';
  durationMs?: number;
}

export interface VerifierCheckRequest {
  prompt: string;
  localDraft: string;
  toolTrace: Array<{ label: string; detail: string; status: string }>;
  documents: ServerAttachedDocument[];
  preferredProvider?: 'auto' | 'gemini' | 'router';
}

export interface VerifierCheckResponse {
  verdict: 'verified' | 'corrected' | 'error';
  provider: 'gemini' | 'router';
  modelUsed: string;
  hallucinationDetected: boolean;
  issues: string[];
  correctedContent: string;
  durationMs: number;
}

export interface VerifierBackendStatus {
  geminiConfigured: boolean;
  routerConfigured: boolean;
  routerModel: string;
}

export interface ModalChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModalChatRequest {
  messages: ModalChatMessage[];
  maxNewTokens?: number;
}

export interface ModalStatusResponse {
  configured: boolean;
  urlConfigured: boolean;
  keyCount: number;
  nextSlot: number;
  lastUsedSlot: number | null;
  model: string;
}

export interface RuntimeSecrets {
  modalApiUrl: string;
  modalApiKeys: string[];
  modalModel: string;
  geminiApiKey: string;
  verifierRouterUrl: string;
  verifierApiKey: string;
  verifierModel: string;
}

