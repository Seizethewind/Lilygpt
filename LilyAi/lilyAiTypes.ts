export type LilyAiChannel = 'web' | 'telegram' | 'local' | 'verifier';

export type LilyAiEngine = 'router' | 'gemini' | 'local-webgpu';

export type LilyAiTonePreset = 'warm-sharp' | 'executive' | 'companion' | 'technical';

export interface LilyAiProfileOverrides {
  displayName?: string;
  tonePreset?: LilyAiTonePreset;
  personalityNotes?: string;
  roleDirective?: string;
  responseStyle?: string;
  guardrailsNotes?: string;
  webChannelNotes?: string;
  telegramChannelNotes?: string;
  updatedAt?: string;
}

export interface LilyAiPromptContext {
  channel: LilyAiChannel;
  engine?: LilyAiEngine;
  webSearchEnabled?: boolean;
  responseFormat?: 'text' | 'json';
  hasImage?: boolean;
  mcpToolNames?: string[];
  activeCustomToolNames?: string[];
  hasWebContainer?: boolean;
  botUsername?: string;
  userRequest?: string;
  memoryContext?: string;
  overrides?: LilyAiProfileOverrides | null;
}

export interface LilyAiPromptSection {
  id: string;
  label: string;
  text: string;
  chars: number;
}

export interface LilyAiCompiledPreview {
  fullPrompt: string;
  totalChars: number;
  sections: LilyAiPromptSection[];
}
