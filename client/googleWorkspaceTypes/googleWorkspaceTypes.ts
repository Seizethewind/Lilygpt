import type {
  AgentSession,
  CustomTool,
  EpisodicExample,
  VirtualFileEntry,
} from '../agentTypes/agentTypes.ts';

export interface WorkspaceBackupBundle {
  version: 1;
  exportedAt: string;
  sessions: AgentSession[];
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  virtualFiles: VirtualFileEntry[];
}

export interface GoogleAccountState {
  isSignedIn: boolean;
  isSigningIn: boolean;
  userEmail: string | null;
  displayName: string | null;
  hasToken: boolean;
  alertsEnabled: boolean;
  ageVerified13Plus: boolean;
  underAgeBlocked: boolean;
  needsFallbackDob: boolean;
  error?: string | null;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
}

export type GmailCleanupCategory = 'promotions' | 'old30d' | 'spam' | 'socialUpdates' | 'oldTrash';

export interface GmailMessagePreview {
  id: string;
  threadId: string;
  sender: string;
  subject: string;
  snippet: string;
  date: string;
  selected: boolean;
}

export interface WorkspaceConfirmRequest {
  title: string;
  summary: string;
  details: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}
