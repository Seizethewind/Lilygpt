export type WorkspaceTab = 'workspace' | 'tools' | 'documents' | 'trace' | 'settings';

export interface StoredSecrets {
  modalApiUrl: string;
  modalApiKeys: string[];
  modalModel: string;
  geminiApiKey: string;
  verifierRouterUrl: string;
  verifierApiKey: string;
  verifierModel: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type ComputeEngineMode = 'modal' | 'local-webgpu';

export type LocalModelPresetId = 'qwen3-0.6b' | 'qwen2.5-0.5b' | 'smollm2-135m';

export type VerifierProviderMode = 'auto' | 'gemini' | 'router';

export type ToolExecutionRuntime = 'node-webcontainer' | 'js-sandbox';

export interface ModalStatusInfo {
  configured: boolean;
  urlConfigured: boolean;
  keyCount: number;
  nextSlot: number;
  lastUsedSlot: number | null;
  model: string;
}

export interface StorageVaultStats {
  usedBytes: number;
  quotaBytes: number;
  persisted: boolean;
  documentCount: number;
  workspaceFileCount: number;
}

export interface VirtualFileEntry {
  path: string;
  content: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface ExecutionRuntimeState {
  crossOriginIsolated: boolean;
  mode: 'webcontainer' | 'worker-fallback';
  status: 'idle' | 'booting' | 'ready' | 'fallback' | 'error';
  detail: string;
}

export interface LocalModelPreset {
  id: LocalModelPresetId;
  label: string;
  hfRepoId: string;
  parameterLabel: string;
  webgpuDtype: 'q4f16' | 'q4';
  wasmDtype: 'q4' | 'q8';
  summary: string;
}

export interface LocalModelState {
  presetId: LocalModelPresetId;
  status: 'idle' | 'loading' | 'ready' | 'error';
  backend: 'webgpu' | 'wasm' | null;
  progressPercent: number;
  progressMessage: string;
  error?: string;
}

export interface AttachedDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
  addedAt: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface TraceStep {
  id: string;
  type: 'thinking' | 'search' | 'tool_call' | 'tool_result' | 'error';
  label: string;
  detail: string;
  status: 'running' | 'completed' | 'error';
  durationMs?: number;
}

export interface CustomTool {
  id: string;
  name: string;
  description: string;
  parametersSchema: string;
  code: string;
  enabled: boolean;
  createdAt: string;
  lastOutput?: string;
}

export interface PendingToolProposal {
  id: string;
  name: string;
  description: string;
  parametersSchema: string;
  code: string;
  sampleArgs: Record<string, unknown>;
  targetRuntime: ToolExecutionRuntime;
  virtualPath?: string;
  status: 'pending' | 'approved' | 'rejected';
  executionOutput?: string;
}

export interface VerificationReport {
  verdict: 'verified' | 'corrected' | 'error';
  provider: 'gemini' | 'router';
  modelUsed: string;
  hallucinationDetected: boolean;
  issues: string[];
  correctedContent: string;
  durationMs: number;
}

export interface VerifierStatusInfo {
  geminiConfigured: boolean;
  routerConfigured: boolean;
  routerModel: string;
}

export interface EpisodicExample {
  id: string;
  prompt: string;
  toolName?: string;
  verifiedAnswer: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  localDraft?: string;
  createdAt: string;
  traceSteps: TraceStep[];
  sources: GroundingSource[];
  pendingToolProposals?: PendingToolProposal[];
  verificationReport?: VerificationReport;
}

export interface AgentSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  documents: AttachedDocument[];
}
