import type { Content, Part } from '@google/genai';
import { buildGeminiContents } from '../buildGeminiContents/buildGeminiContents.ts';
import { createGeminiClient } from '../createGeminiClient/createGeminiClient.ts';
import { declareAgentTools } from '../declareAgentTools/declareAgentTools.ts';
import { executeAgentTool } from '../executeAgentTool/executeAgentTool.ts';
import { extractGroundingSources } from '../extractGroundingSources/extractGroundingSources.ts';
import type {
  ServerAttachedDocument,
  ServerChatMessage,
  ServerGroundingSource,
  ServerTraceEvent,
} from '../serverTypes/serverTypes.ts';

export async function runAgentTurn(params: {
  messages: ServerChatMessage[];
  documents: ServerAttachedDocument[];
  webSearchEnabled: boolean;
  geminiApiKey?: string;
  signal: AbortSignal;
  onTrace: (event: ServerTraceEvent) => void;
  onDelta: (text: string) => void;
  onSources: (sources: ServerGroundingSource[]) => void;
}): Promise<void> {
  const ai = createGeminiClient(params.geminiApiKey);
  const contents: Content[] = buildGeminiContents(params.messages, params.documents);
  const functionDeclarations = declareAgentTools();
  const tools = params.webSearchEnabled
    ? [{ googleSearch: {} }, { functionDeclarations }]
    : [{ functionDeclarations }];

  const allSources = new Map<string, ServerGroundingSource>();
  const systemInstruction =
    'You are LilyAi, a calm, precise, tool-using editorial AI assistant. ' +
    'Cite verified sources when using web search, use evaluateMath for exact arithmetic, ' +
    'use searchSessionDocuments when inspecting long attached texts, and respond in clear structured Markdown.';

  for (let step = 0; step < 4; step++) {
    if (params.signal.aborted) {
      return;
    }

    const stepStart = Date.now();
    const thinkId = `think-${step}-${stepStart}`;
    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: step === 0 ? 'Analyzing request' : 'Synthesizing tool results',
      detail: params.webSearchEnabled
        ? 'Planning response with web grounding and workspace tools'
        : 'Planning response with workspace tools',
      status: 'running',
    });

    const stream = await ai.models.generateContentStream({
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
    });

    const collectedParts: Part[] = [];
    const functionCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> = [];
    let thoughtNotes = '';

    for await (const chunk of stream) {
      if (params.signal.aborted) {
        return;
      }

      const candidateParts = chunk.candidates?.[0]?.content?.parts ?? [];
      for (const part of candidateParts) {
        collectedParts.push(part);
        if (part.thought && part.text) {
          thoughtNotes += part.text;
        }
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
        for (const source of chunkSources) {
          allSources.set(source.url, source);
        }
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

      if (chunk.text) {
        params.onDelta(chunk.text);
      }
    }

    params.onTrace({
      id: thinkId,
      type: 'thinking',
      label: step === 0 ? 'Analyzing request' : 'Synthesizing tool results',
      detail: thoughtNotes.trim()
        ? thoughtNotes.trim().slice(0, 320)
        : 'Reasoning pass completed',
      status: 'completed',
      durationMs: Date.now() - stepStart,
    });

    if (functionCalls.length === 0) {
      break;
    }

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
        const executed = executeAgentTool(toolName, call.args ?? {}, params.documents);
        params.onTrace({
          id: callId,
          type: 'tool_result',
          label: `Result · ${toolName}`,
          detail: executed.summary,
          status: 'completed',
          durationMs: Date.now() - callStart,
        });
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: toolName,
            response: executed.output,
          },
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
          functionResponse: {
            id: call.id,
            name: toolName,
            response: { error: message },
          },
        });
      }
    }

    contents.push({ role: 'model', parts: collectedParts });
    contents.push({ role: 'user', parts: responseParts });
  }
}
