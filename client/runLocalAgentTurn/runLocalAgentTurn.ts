import type {
  AgentSession, CustomTool, EpisodicExample, PendingToolProposal, TraceStep,
} from '../agentTypes/agentTypes.ts';
import { buildLocalAgentMessages } from '../buildLocalAgentMessages/buildLocalAgentMessages.ts';
import { createToolProposal } from '../createToolProposal/createToolProposal.ts';
import { executeSandboxedJsTool } from '../executeSandboxedJsTool/executeSandboxedJsTool.ts';
import {
  buildWorkspaceToolProposal, enrichLocalGmailProposalArgs, isWorkspaceReadTool,
  isWorkspaceWriteTool, runWorkspaceReadToolClient,
} from '../executeWorkspaceAgentTool/executeWorkspaceAgentTool.ts';
import { getWebContainerInstance } from '../getWebContainerInstance/getWebContainerInstance.ts';
import { normalizeWorkspacePath } from '../normalizeWorkspacePath/normalizeWorkspacePath.ts';
import { parseModelOutput } from '../parseModelOutput/parseModelOutput.ts';
import { runBuiltInClientTool } from '../runBuiltInClientTool/runBuiltInClientTool.ts';
import { syncVirtualWorkspaceFiles } from '../syncVirtualWorkspaceFiles/syncVirtualWorkspaceFiles.ts';

export async function runLocalAgentTurn(params: {
  session: AgentSession;
  assistantMessageId: string;
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  recalledContext?: string;
  correctionFeedback?: string;
  attemptLabel?: string;
  getAccessToken: () => string | null;
  invalidateToken: () => void;
  generateText: (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    onToken: (fullText: string) => void
  ) => Promise<string>;
  onUpdateMessage: (updater: {
    content?: string;
    localDraft?: string;
    traceStep?: TraceStep;
    proposal?: PendingToolProposal;
  }) => void;
}): Promise<{
  finalDraft: string;
  traceSteps: TraceStep[];
  usedToolName?: string;
  hasPendingProposal: boolean;
}> {
  const isIsolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
  const workingMessages = buildLocalAgentMessages({
    history: params.session.messages.filter((m) => m.id !== params.assistantMessageId),
    documents: params.session.documents,
    customTools: params.customTools,
    episodicExamples: params.episodicExamples,
    webContainerAvailable: isIsolated,
    recalledContext: params.recalledContext,
  });

  if (params.correctionFeedback) {
    workingMessages.push({ role: 'user', content: params.correctionFeedback });
  }

  const collectedTrace: TraceStep[] = [];
  const previewCache = new Map<string, Record<string, unknown>>();
  let finalDraft = '';
  let usedToolName: string | undefined;
  let hasPendingProposal = false;

  for (let step = 0; step < 3; step++) {
    const startedAt = Date.now();
    const thinkId = `local-think-${params.attemptLabel ?? '0'}-${step}-${startedAt}`;
    const thinkLabel = params.attemptLabel
      ? `Local Reasoning (${params.attemptLabel})`
      : 'Local Reasoning';

    const rawOutput = await params.generateText(workingMessages, (streamedFull) => {
      const parsed = parseModelOutput(streamedFull);
      if (parsed.thinking) {
        params.onUpdateMessage({
          traceStep: {
            id: thinkId, type: 'thinking', label: thinkLabel,
            detail: parsed.thinking.slice(0, 360), status: 'running',
          },
        });
      }
      if (parsed.answer && !params.correctionFeedback) {
        params.onUpdateMessage({ content: parsed.answer, localDraft: parsed.answer });
      }
    });

    const parsed = parseModelOutput(rawOutput);
    if (parsed.thinking) {
      const doneThink: TraceStep = {
        id: thinkId, type: 'thinking', label: thinkLabel,
        detail: parsed.thinking.slice(0, 360), status: 'completed', durationMs: Date.now() - startedAt,
      };
      collectedTrace.push(doneThink);
      params.onUpdateMessage({ traceStep: doneThink });
    }

    if (parsed.toolCalls.length === 0) {
      finalDraft = parsed.answer || rawOutput.trim();
      params.onUpdateMessage({
        ...(params.correctionFeedback ? {} : { content: finalDraft }),
        localDraft: finalDraft,
      });
      break;
    }

    const toolCall = parsed.toolCalls[0];
    usedToolName = toolCall.name;

    if (
      toolCall.name === 'createTool' || toolCall.name === 'runNodeScript' ||
      toolCall.name === 'writeVirtualFile' || isWorkspaceWriteTool(toolCall.name)
    ) {
      const enrichedArgs = enrichLocalGmailProposalArgs(toolCall.name, toolCall.arguments, previewCache);
      const proposal = isWorkspaceWriteTool(toolCall.name)
        ? buildWorkspaceToolProposal(toolCall.name, enrichedArgs)
        : createToolProposal(toolCall.name, toolCall.arguments, isIsolated);
      const proposeStep: TraceStep = {
        id: proposal.id, type: 'tool_call', label: `Proposed · ${proposal.name}`,
        detail: `Waiting for user approval (${proposal.targetRuntime}).`, status: 'running',
      };
      collectedTrace.push(proposeStep);
      hasPendingProposal = true;
      finalDraft = parsed.answer || `I prepared "${proposal.description}" and paused for your approval before running it.`;
      params.onUpdateMessage({ content: finalDraft, localDraft: finalDraft, traceStep: proposeStep, proposal });
      break;
    }

    const callStart = Date.now();
    const callStepId = `local-tool-${step}-${callStart}`;
    try {
      const customMatch = params.customTools.find((t) => t.enabled && t.name === toolCall.name);
      let resultOutput: unknown;
      let summary = '';

      if (isWorkspaceReadTool(toolCall.name)) {
        const wsRes = await runWorkspaceReadToolClient(
          toolCall.name, toolCall.arguments, params.getAccessToken, params.invalidateToken
        );
        if (toolCall.name === 'gmail_scan' && Array.isArray(wsRes.output.previews)) {
          for (const item of wsRes.output.previews as Array<Record<string, unknown>>) {
            if (typeof item.id === 'string') previewCache.set(item.id, item);
          }
        }
        resultOutput = wsRes.output;
        summary = wsRes.summary;
      } else if (toolCall.name === 'listVirtualFiles' || toolCall.name === 'readVirtualFile') {
        const wc = await getWebContainerInstance();
        if (!wc) throw new Error('WebContainer requires cross-origin isolation (standalone tab).');
        if (toolCall.name === 'listVirtualFiles') {
          const files = await syncVirtualWorkspaceFiles(wc);
          resultOutput = { files: files.map((f) => ({ path: f.path, sizeBytes: f.sizeBytes })) };
          summary = `Listed ${files.length} virtual file(s) in /workspace`;
        } else {
          const safePath = normalizeWorkspacePath(String(toolCall.arguments.path ?? ''));
          const text = await wc.fs.readFile(safePath, 'utf-8');
          resultOutput = { path: safePath, content: text.slice(0, 8000) };
          summary = `Read ${safePath} (${text.length} chars)`;
        }
      } else if (customMatch) {
        resultOutput = await executeSandboxedJsTool(customMatch.code, toolCall.arguments);
        summary = JSON.stringify(resultOutput).slice(0, 220);
      } else {
        const builtIn = runBuiltInClientTool(toolCall.name, toolCall.arguments, params.session.documents);
        resultOutput = builtIn.output;
        summary = builtIn.summary;
      }

      const serializedOutput =
        typeof resultOutput !== 'undefined' ? (JSON.stringify(resultOutput) ?? '').slice(0, 24000) : undefined;
      const resultStep: TraceStep = {
        id: callStepId, type: 'tool_result', label: `Tool · ${toolCall.name}`,
        detail: summary, rawOutput: serializedOutput, status: 'completed', durationMs: Date.now() - callStart,
      };
      collectedTrace.push(resultStep);
      params.onUpdateMessage({ traceStep: resultStep });

      workingMessages.push({ role: 'assistant', content: rawOutput });
      workingMessages.push({
        role: 'user',
        content: `Tool "${toolCall.name}" output:\n${JSON.stringify(resultOutput)}\nProvide a clear final response.`,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Tool failed';
      const errStep: TraceStep = {
        id: callStepId, type: 'error', label: `Tool Error · ${toolCall.name}`,
        detail: errMsg, status: 'error', durationMs: Date.now() - callStart,
      };
      collectedTrace.push(errStep);
      params.onUpdateMessage({ traceStep: errStep });
      workingMessages.push({ role: 'assistant', content: rawOutput });
      workingMessages.push({
        role: 'user',
        content: `Tool "${toolCall.name}" returned an error: ${errMsg}. Explain and finish.`,
      });
    }
  }

  return { finalDraft, traceSteps: collectedTrace, usedToolName, hasPendingProposal };
}
