export type HistoryCategory = 'chats' | 'successful' | 'errors' | 'verified' | 'research' | 'urls';

export type TaskOutcome = 'succeeded' | 'failed';

export type TaskVerificationVerdict = 'verified' | 'corrected' | 'failed' | 'error' | 'skipped';

export type MemoryKind = 'error_avoidance' | 'verified_lesson' | 'research_fact' | 'preference';

export interface SupabaseTaskRunRow {
  id: string;
  user_id: string;
  session_id: string | null;
  message_id: string | null;
  prompt_summary: string;
  outcome: TaskOutcome;
  verification_verdict: TaskVerificationVerdict;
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

export interface SupabaseResearchRow {
  id: string;
  user_id: string;
  session_id: string | null;
  query: string;
  summary: string;
  provider: string;
  sources: Array<{ title: string; url: string }>;
  created_at: string;
}

export interface SupabaseUrlRow {
  id: string;
  user_id: string;
  normalized_url: string;
  display_url: string;
  title: string;
  domain: string;
  source_type: 'web_search' | 'user_prompt' | 'tool_fetch';
  first_seen_at: string;
  last_seen_at: string;
  cite_count: number;
}

export interface SupabaseMemoryRow {
  id: string;
  user_id: string;
  source_run_id: string | null;
  memory_type: MemoryKind;
  prompt: string;
  content: string;
  lesson: string | null;
  tool_name: string | null;
  keywords: string[];
  was_correction: boolean;
  hit_count: number;
  created_at: string;
}

export interface RecalledMatchRow {
  id: string;
  source_kind: 'memory' | 'research';
  memory_type: MemoryKind;
  prompt: string;
  content: string;
  lesson: string | null;
  tool_name: string | null;
  score: number;
  created_at: string;
}

export interface IncomingSyncSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  totalMessageCount?: number;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    localDraft?: string;
    routedVia?: string;
    routingReason?: string;
    traceSteps?: unknown[];
    sources?: Array<{ title: string; url: string }>;
    verificationReport?: { verdict?: string; attemptsUsed?: number };
    createdAt: string;
  }>;
}

export interface IncomingSyncEpisodic {
  id: string;
  prompt: string;
  toolName?: string;
  verifiedAnswer: string;
  lesson?: string;
  keywords?: string[];
  wasCorrection?: boolean;
  createdAt: string;
}
