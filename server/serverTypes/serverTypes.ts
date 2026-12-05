import type { LilyAiProfileOverrides } from '../../LilyAi/lilyAiTypes.ts';

export type SpecialistProviderMode = 'auto' | 'gemini' | 'router';
export type AgentResponseFormat = 'text' | 'json';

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

export interface ServerWorkspaceProposal {
  toolName:
    | 'gmail_send'
    | 'gmail_reply'
    | 'gmail_draft'
    | 'gmail_archive'
    | 'gmail_trash'
    | 'gmail_delete_trash'
    | 'drive_backup'
    | 'drive_delete'
    | 'calendar_create'
    | 'calendar_update'
    | 'tasks_create'
    | 'tasks_complete'
    | 'telegram_send'
    | 'mcp_tool_call';
  targetRuntime: 'gmail-action' | 'drive-action' | 'calendar-action' | 'tasks-action' | 'telegram-action' | 'mcp-action';
  description: string;
  args: Record<string, unknown>;
}

export interface VerifierCheckRequest {
  uid?: string;
  prompt: string;
  localDraft: string;
  toolTrace: Array<{ label: string; detail: string; status: string; rawOutput?: string }>;
  documents: ServerAttachedDocument[];
  preferredProvider?: SpecialistProviderMode;
  attemptNumber?: number;
  maxAttempts?: number;
  lilyAiOverrides?: LilyAiProfileOverrides;
}

export interface VerifierCheckResponse {
  verdict: 'verified' | 'corrected' | 'error';
  provider: 'gemini' | 'router';
  modelUsed: string;
  hallucinationDetected: boolean;
  issues: string[];
  correctedContent: string;
  lesson?: string;
  durationMs: number;
}

export interface VerifierComposeRequest {
  uid?: string;
  prompt: string;
  finalDraft: string;
  toolTrace?: Array<{ label: string; detail: string; status: string; rawOutput?: string }>;
  succeeded: boolean;
  attemptsUsed: number;
  maxAttempts: number;
  issues: string[];
  preferredProvider?: SpecialistProviderMode;
  lilyAiOverrides?: LilyAiProfileOverrides;
}

export interface VerifierComposeResponse {
  composedMessage: string;
  provider: 'gemini' | 'router' | 'fallback';
  modelUsed: string;
  durationMs: number;
}

export interface VerifierBackendStatus {
  geminiConfigured: boolean;
  routerConfigured: boolean;
  routerModel: string;
}

export interface RouterChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RouterChatRequest {
  messages: RouterChatMessage[];
  maxNewTokens?: number;
}

export interface RouterStatusResponse {
  configured: boolean;
  urlConfigured: boolean;
  keyCount: number;
  nextSlot: number;
  lastUsedSlot: number | null;
  model: string;
}

export interface ServerEnvKeyAttempt {
  index: number;
  slot: number;
  key: string;
}

export interface ServerEnvMaskedEntry {
  name: string;
  isPreset: boolean;
  isSet: boolean;
  keyCount: number;
  maskedPreview: string;
  nextSlot: number;
  lastUsedSlot: number | null;
}
