import type {
  AttachedDocument,
  GroundingSource,
  PendingToolProposal,
  TraceStep,
  VerifierProviderMode,
} from '../agentTypes/agentTypes.ts';
import { buildFirebaseAuthHeaders } from '../buildFirebaseAuthHeaders/buildFirebaseAuthHeaders.ts';
import { buildWorkspaceToolProposal } from '../executeWorkspaceAgentTool/executeWorkspaceAgentTool.ts';

export async function streamAgentReply(params: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  documents: AttachedDocument[];
  webSearchEnabled: boolean;
  responseFormat?: 'text' | 'json';
  preferredProvider?: VerifierProviderMode;
  memoryContext?: string;
  googleAccessToken?: string | null;
  signal: AbortSignal;
  onTrace: (step: TraceStep) => void;
  onDelta: (text: string) => void;
  onSources: (sources: GroundingSource[]) => void;
  onProposal?: (proposal: PendingToolProposal) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await buildFirebaseAuthHeaders()),
  };
  if (params.googleAccessToken) {
    headers.Authorization = `Bearer ${params.googleAccessToken}`;
  }

  const response = await fetch('/api/agent/chat', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      messages: params.messages,
      documents: params.documents,
      webSearchEnabled: params.webSearchEnabled,
      ...(params.responseFormat ? { responseFormat: params.responseFormat } : {}),
      preferredProvider: params.preferredProvider ?? 'auto',
      ...(params.memoryContext ? { memoryContext: params.memoryContext } : {}),
    }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || `Request failed with status ${response.status}.`);
  }

  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processFrames = (frames: string[]) => {
    for (const frame of frames) {
      const lines = frame.split('\n');
      let eventName = 'message';
      let dataLine = '';

      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }

      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine) as Record<string, unknown>;
      if (eventName === 'trace') {
        params.onTrace(parsed as unknown as TraceStep);
      } else if (eventName === 'delta' && typeof parsed.text === 'string') {
        params.onDelta(parsed.text);
      } else if (eventName === 'sources' && Array.isArray(parsed.sources)) {
        params.onSources(parsed.sources as GroundingSource[]);
      } else if (eventName === 'proposal' && typeof parsed.toolName === 'string') {
        const proposal = buildWorkspaceToolProposal(
          parsed.toolName,
          (parsed.args as Record<string, unknown>) ?? {}
        );
        params.onProposal?.(proposal);
      } else if (eventName === 'error' && typeof parsed.error === 'string') {
        throw new Error(parsed.error);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) processFrames(buffer.split('\n\n'));
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    processFrames(frames);
  }
}
