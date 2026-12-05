import type { AgentSession, TraceStep } from '../agentTypes/agentTypes.ts';
import { extractTurnUrls } from '../extractUrlsFromText/extractUrlsFromText.ts';
import { recordTurnHistory } from '../historyApiService/historyApiService.ts';

function collectToolNames(traceSteps: TraceStep[]): string[] {
  const names = new Set<string>();
  for (const step of traceSteps) {
    if (step.type === 'tool_call' || step.type === 'tool_result') {
      const stripped = step.label.replace(/^(Tool|Result|Tool Error)\s*·\s*/i, '').trim();
      if (stripped) names.add(stripped);
    }
  }
  return Array.from(names);
}

export async function captureTurnHistory(params: {
  session: AgentSession;
  assistantMessageId?: string;
  promptText: string;
  startedAtMs: number;
  webSearchEnabled: boolean;
  errorMessage?: string;
  onRecorded?: () => void;
}): Promise<void> {
  const assistantMsg = params.assistantMessageId
    ? params.session.messages.find((m) => m.id === params.assistantMessageId)
    : [...params.session.messages].reverse().find((m) => m.role === 'assistant');

  const durationMs = Math.max(0, Date.now() - params.startedAtMs);
  const traceSteps = assistantMsg?.traceSteps ?? [];
  const sources = assistantMsg?.sources ?? [];
  const report = assistantMsg?.verificationReport;
  const errorTrace = traceSteps.find((t) => t.status === 'error');

  const hasFatalError = Boolean(params.errorMessage) || report?.verdict === 'failed' || report?.verdict === 'error';
  const outcome: 'succeeded' | 'failed' = hasFatalError ? 'failed' : 'succeeded';
  const verificationVerdict = report?.verdict ?? (params.errorMessage ? 'error' : 'skipped');
  const toolNames = collectToolNames(traceSteps);
  const assistantText = assistantMsg?.content ?? '';

  const errorDetail =
    params.errorMessage ||
    (hasFatalError ? report?.issues?.[0] || errorTrace?.detail || 'Task ended without verification.' : undefined);

  const urls = extractTurnUrls({
    promptText: params.promptText,
    assistantText,
    sources,
  });

  const shouldLogResearch =
    !params.errorMessage &&
    assistantText.trim().length > 0 &&
    (params.webSearchEnabled || sources.length > 0);

  const assistantIdx = assistantMsg
    ? params.session.messages.findIndex((m) => m.id === assistantMsg.id)
    : -1;
  const prevMsg = assistantIdx > 0 ? params.session.messages[assistantIdx - 1] : undefined;
  const deltaMessages = [
    ...(prevMsg && prevMsg.role === 'user' ? [prevMsg] : []),
    ...(assistantMsg ? [assistantMsg] : []),
  ].map((msg) => ({
    ...msg,
    ...(msg.traceSteps
      ? { traceSteps: msg.traceSteps.map(({ rawOutput: _raw, ...rest }) => rest) }
      : {}),
  }));

  try {
    await recordTurnHistory({
      session: {
        ...params.session,
        documents: [],
        totalMessageCount: params.session.messages.length,
        messages: deltaMessages,
      },
      taskRun: {
        id: `run-${assistantMsg?.id ?? Date.now()}`,
        sessionId: params.session.id,
        messageId: assistantMsg?.id,
        promptSummary: params.promptText.slice(0, 280),
        outcome,
        verificationVerdict,
        attemptsUsed: report?.attemptsUsed ?? 1,
        maxAttempts: report?.maxAttempts ?? 1,
        provider: report?.provider ?? assistantMsg?.routedVia ?? 'local',
        modelUsed: report?.modelUsed,
        toolNames,
        issues: report?.issues ?? [],
        errorDetail,
        lesson: report?.lesson ?? (hasFatalError && errorDetail ? `Avoid failure: ${errorDetail}` : undefined),
        durationMs,
      },
      ...(shouldLogResearch
        ? {
            research: {
              id: `res-${assistantMsg?.id ?? Date.now()}`,
              sessionId: params.session.id,
              query: params.promptText.slice(0, 280),
              summary: assistantText.slice(0, 1200),
              provider: assistantMsg?.routedVia ?? 'gemini',
              sources,
            },
          }
        : {}),
      ...(urls.length > 0 ? { urls } : {}),
    });
    params.onRecorded?.();
  } catch {
    // Cloud capture is best-effort so offline/unconfigured mode stays uninterrupted.
  }
}
