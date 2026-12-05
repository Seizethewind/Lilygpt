import type { AgentSession, EpisodicExample, GroundingSource } from '../agentTypes/agentTypes.ts';

export type HistoryCategory = 'chats' | 'successful' | 'errors' | 'verified' | 'research' | 'urls' | 'telegram';

export interface HistoryCounts {
  chats: number;
  successful: number;
  errors: number;
  verified: number;
  research: number;
  urls: number;
  memories: number;
  telegram?: number;
}

export interface CloudSessionSummary {
  id: string;
  title: string;
  message_count: number;
  last_routed_via: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskRunEntry {
  id: string;
  session_id: string | null;
  message_id: string | null;
  prompt_summary: string;
  outcome: 'succeeded' | 'failed';
  verification_verdict: 'verified' | 'corrected' | 'failed' | 'error' | 'skipped';
  attempts_used: number;
  max_attempts: number;
  provider: string;
  model_used: string | null;
  tool_names: string[];
  issues: string[];
  error_detail: string | null;
  lesson: string | null;
  duration_ms: number;
  created_at: string;
}

export interface ResearchEntry {
  id: string;
  session_id: string | null;
  query: string;
  summary: string;
  provider: string;
  sources: GroundingSource[];
  created_at: string;
}

export interface UrlHistoryEntry {
  id: string;
  normalized_url: string;
  display_url: string;
  title: string;
  domain: string;
  source_type: 'web_search' | 'user_prompt' | 'tool_fetch';
  first_seen_at: string;
  last_seen_at: string;
  cite_count: number;
}

export interface RecalledMemoryItem {
  id: string;
  source_kind: 'memory' | 'research';
  memory_type: 'error_avoidance' | 'verified_lesson' | 'research_fact' | 'preference';
  prompt: string;
  content: string;
  lesson: string | null;
  tool_name: string | null;
  score: number;
  created_at: string;
}

export interface SupabaseSyncStatus {
  configured: boolean;
  syncState: 'idle' | 'syncing' | 'synced' | 'error' | 'unconfigured';
  lastSyncedAt: string | null;
  counts: HistoryCounts | null;
  error?: string;
}

export interface TurnRecordPayload {
  session?: AgentSession & { totalMessageCount?: number };
  taskRun?: {
    id?: string;
    sessionId?: string;
    messageId?: string;
    promptSummary: string;
    outcome: 'succeeded' | 'failed';
    verificationVerdict: 'verified' | 'corrected' | 'failed' | 'error' | 'skipped';
    attemptsUsed?: number;
    maxAttempts?: number;
    provider?: string;
    modelUsed?: string;
    toolNames?: string[];
    issues?: string[];
    errorDetail?: string;
    lesson?: string;
    durationMs?: number;
  };
  research?: {
    id?: string;
    sessionId?: string;
    query: string;
    summary: string;
    provider?: string;
    sources?: GroundingSource[];
  };
  urls?: Array<{ url: string; title?: string; sourceType?: 'web_search' | 'user_prompt' | 'tool_fetch' }>;
}

export interface SyncWorkspacePayload {
  sessions: AgentSession[];
  episodicExamples: EpisodicExample[];
}

export interface TelegramTaskItem {
  id: string;
  chatId: string;
  kind: 'chat' | 'image' | 'image_json' | 'command';
  status: 'queued' | 'running' | 'completed' | 'failed';
  stageLabel: string;
  promptSummary: string;
  routedVia?: 'router' | 'gemini' | 'command';
  durationMs?: number;
  errorDetail?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}
