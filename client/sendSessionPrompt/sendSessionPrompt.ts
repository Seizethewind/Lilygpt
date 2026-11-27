import type { AgentSession, TraceStep } from '../agentTypes/agentTypes.ts';
import { streamAgentReply } from '../streamAgentReply/streamAgentReply.ts';

export async function sendSessionPrompt(params: {
  session: AgentSession;
  text: string;
  webSearchEnabled: boolean;
  signal: AbortSignal;
  updateSession: (updater: (session: AgentSession) => AgentSession) => void;
  onAssistantMessageCreated: (messageId: string) => void;
}): Promise<void> {
  const now = new Date().toISOString();
  const userMessageId = `msg-user-${Date.now()}`;
  const assistantMessageId = `msg-ai-${Date.now() + 1}`;
  const historyForRequest = [
    ...params.session.messages.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content: params.text },
  ];

  params.updateSession((s) => ({
    ...s,
    title: s.messages.length === 0 ? params.text.slice(0, 42) : s.title,
    updatedAt: now,
    messages: [
      ...s.messages,
      {
        id: userMessageId,
        role: 'user',
        content: params.text,
        createdAt: now,
        traceSteps: [],
        sources: [],
      },
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        createdAt: now,
        traceSteps: [],
        sources: [],
      },
    ],
  }));

  params.onAssistantMessageCreated(assistantMessageId);

  await streamAgentReply({
    messages: historyForRequest,
    documents: params.session.documents,
    webSearchEnabled: params.webSearchEnabled,
    signal: params.signal,
    onTrace: (step: TraceStep) => {
      params.updateSession((s) => ({
        ...s,
        messages: s.messages.map((m) => {
          if (m.id !== assistantMessageId) {
            return m;
          }
          const existingIdx = m.traceSteps.findIndex((t) => t.id === step.id);
          const nextTrace =
            existingIdx >= 0
              ? m.traceSteps.map((t, i) => (i === existingIdx ? step : t))
              : [...m.traceSteps, step];
          return { ...m, traceSteps: nextTrace };
        }),
      }));
    },
    onDelta: (deltaText) => {
      params.updateSession((s) => ({
        ...s,
        updatedAt: new Date().toISOString(),
        messages: s.messages.map((m) =>
          m.id === assistantMessageId ? { ...m, content: m.content + deltaText } : m
        ),
      }));
    },
    onSources: (sources) => {
      params.updateSession((s) => ({
        ...s,
        messages: s.messages.map((m) =>
          m.id === assistantMessageId ? { ...m, sources } : m
        ),
      }));
    },
  });
}
