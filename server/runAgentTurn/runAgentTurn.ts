import type { Content, Part } from '@google/genai';
import { buildGeminiContents } from '../buildGeminiContents/buildGeminiContents.ts';
import { declareAgentTools } from '../declareAgentTools/declareAgentTools.ts';
import { dispatchSpecialistToolCall } from '../dispatchSpecialistToolCall/dispatchSpecialistToolCall.ts';
import { executeWithGeminiKeyRing } from '../executeWithGeminiKeyRing/executeWithGeminiKeyRing.ts';
import { extractGroundingSources } from '../extractGroundingSources/extractGroundingSources.ts';
import { loadActiveMcpRegistry } from '../mcpAgentBridge/mcpAgentBridge.ts';
import type {
  ServerAttachedDocument, ServerChatMessage, ServerGroundingSource, ServerTraceEvent, ServerWorkspaceProposal,
} from '../serverTypes/serverTypes.ts';

export async function runAgentTurn(params: {
  messages: ServerChatMessage[];
  documents: ServerAttachedDocument[];
  webSearchEnabled: boolean;
  memoryContext?: string;
  userId?: string;
  googleAccessToken?: string;
  signal: AbortSignal;
  onTrace: (event: ServerTraceEvent) => void;
  onDelta: (text: string) => void;
  onSources: (sources: ServerGroundingSource[]) => void;
  onProposal: (proposal: ServerWorkspaceProposal) => void;
}): Promise<void> {
  const contents: Content[] = buildGeminiContents(params.messages, params.documents);
  const mcpRegistry = await loadActiveMcpRegistry();
  const functionDeclarations = [...declareAgentTools(), ...mcpRegistry.geminiDecls];
  const tools = params.webSearchEnabled ? [{ googleSearch: {} }, { functionDeclarations }] : [{ functionDeclarations }];

  const allSources = new Map<string, ServerGroundingSource>();
  const memorySuffix = params.memoryContext?.trim()
    ? `\n\nRelevant persistent memory & past research:\n${params.memoryContext.trim().slice(0, 2400)}`
    : '';
  const previewCache = new Map<string, Record<string, unknown>>();
  const systemInstruction =
    'You are Lilygpt (Specialist Engine powered by Gemini 4 Hydrogen), a calm, precise, tool-using assistant. ' +
    'Cite verified sources when using web search or fetch_webpage, inspect attached PDFs/images accurately, use evaluateMath for arithmetic, ' +
    'use gmail_scan / gmail_read / drive_list / drive_read_backup / drive_search / drive_read_file / calendar_list / tasks_list / telegram_status / fetch_webpage for read-only lookups, ' +
    'and propose gmail_send / gmail_reply / gmail_draft / gmail_archive / gmail_trash / gmail_delete_trash / calendar_create / calendar_update / tasks_create / tasks_complete / telegram_send / drive_backup / drive_delete ' +
    'when the user wants to send, reply, draft, archive, trash, permanently delete old Trash, schedule/update events, manage tasks, send a Telegram message, or backup/delete Drive data. ' +
    'For active mail older than 30 days (when Trash is not mentioned), scan category "old30d" and immediately propose gmail_trash (passing query "older_than:30d -in:trash" and/or matchedIds). ' +
    'For Trash deletion (when Trash is mentioned), scan category "oldTrash" (default in:trash older_than:30d) and immediately propose gmail_delete_trash. ' +
    'Do not exhaust tokens listing dozens of emails in prose before proposing the deletion tool; show up to 10 detailed highlights (Subject, From, Date, Snippet) plus the exact total match count in structured Markdown.' + memorySuffix;

  for (let step = 0; step < 4; step++) {
    if (params.signal.aborted) return;

    const stepStart = Date.now();
    const thinkId = `think-${step}-${stepStart}`;
    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: step === 0 ? 'Gemini 4 Hydrogen · Analyzing' : 'Gemini 4 Hydrogen · Synthesizing',
      detail: params.webSearchEnabled
        ? 'Running with Google Search grounding, PDF vision, and Workspace tools'
        : 'Running with PDF vision and Workspace tools',
      status: 'running',
    });

    const stream = await executeWithGeminiKeyRing(
      (ai) =>
        ai.models.generateContentStream({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            tools,
            ...(params.webSearchEnabled
              ? { toolConfig: { includeServerSideToolInvocations: true } }
              : {}),
            abortSignal: params.signal,
          },
        }),
      params.signal
    );

    const collectedParts: Part[] = [];
    const functionCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> = [];
    let thoughtNotes = '';

    for await (const chunk of stream) {
      if (params.signal.aborted) return;

      const candidateParts = chunk.candidates?.[0]?.content?.parts ?? [];
      for (const part of candidateParts) {
        collectedParts.push(part);
        if (part.thought && part.text) thoughtNotes += part.text;
      }

      if (chunk.functionCalls?.length) {
        for (const call of chunk.functionCalls) {
          functionCalls.push({
            id: call.id,
            name: call.name,
            args: (call.args as Record<string, unknown> | undefined) ?? {},
          });
        }
      }

      const chunkSources = extractGroundingSources(chunk);
      if (chunkSources.length > 0) {
        for (const source of chunkSources) allSources.set(source.url, source);
        params.onSources(Array.from(allSources.values()));
      }

      const queries = chunk.candidates?.[0]?.groundingMetadata?.webSearchQueries;
      if (queries?.length) {
        params.onTrace({
          id: `search-${step}-${Date.now()}`,
          type: 'search',
          label: 'Web Search Grounding',
          detail: queries.join(' · '),
          status: 'completed',
          durationMs: Date.now() - stepStart,
        });
      }

      if (chunk.text) params.onDelta(chunk.text);
    }

    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: step === 0 ? 'Gemini 4 Hydrogen · Analyzing' : 'Gemini 4 Hydrogen · Synthesizing',
      detail: thoughtNotes.trim() ? thoughtNotes.trim().slice(0, 320) : 'Reasoning pass completed',
      status: 'completed',
      durationMs: Date.now() - stepStart,
    });

    if (functionCalls.length === 0) break;

    const responseParts: Part[] = [];
    for (const call of functionCalls) {
      const toolName = call.name ?? 'unknownTool';
      const callStart = Date.now();
      const callId = `tool-${step}-${toolName}-${callStart}`;

      params.onTrace({
        id: callId,
        type: 'tool_call',
        label: `Tool · ${toolName}`,
        detail: JSON.stringify(call.args ?? {}),
        status: 'running',
      });

      try {
        const executed = await dispatchSpecialistToolCall({
          toolName,
          args: call.args ?? {},
          documents: params.documents,
          userId: params.userId,
          googleAccessToken: params.googleAccessToken,
          previewCache,
          mcpRegistry,
          onProposal: params.onProposal,
          onSources: (found) => {
            for (const s of found) allSources.set(s.url, s);
            params.onSources(Array.from(allSources.values()));
          },
        });
        params.onTrace({
          id: callId,
          type: 'tool_result',
          label: `Result · ${toolName}`,
          detail: executed.summary,
          status: 'completed',
          durationMs: Date.now() - callStart,
        });
        responseParts.push({
          functionResponse: { id: call.id, name: toolName, response: executed.output },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Tool execution error';
        params.onTrace({
          id: callId,
          type: 'error',
          label: `Tool Error · ${toolName}`,
          detail: message,
          status: 'error',
          durationMs: Date.now() - callStart,
        });
        responseParts.push({
          functionResponse: { id: call.id, name: toolName, response: { error: message } },
        });
      }
    }

    contents.push({ role: 'model', parts: collectedParts });
    contents.push({ role: 'user', parts: responseParts });
  }
}
