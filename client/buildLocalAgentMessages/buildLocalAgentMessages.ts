import { loadLocalLilyAiOverrides } from '../../LilyAi/overrideSanitizer.ts';
import { composeLilyAiSystemPrompt } from '../../LilyAi/promptBuilder.ts';
import type {
  AttachedDocument,
  ChatMessage,
  CustomTool,
  EpisodicExample,
} from '../agentTypes/agentTypes.ts';
import { searchEpisodicMemory } from '../searchEpisodicMemory/searchEpisodicMemory.ts';

export function buildLocalAgentMessages(params: {
  history: ChatMessage[];
  documents: AttachedDocument[];
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  webContainerAvailable: boolean;
  latestPrompt?: string;
  recalledContext?: string;
}): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const enabledCustomTools = params.customTools.filter((tool) => tool.enabled);
  const customToolBlock = enabledCustomTools
    .map((tool) => `- ${tool.name}: ${tool.description} (parameters: ${tool.parametersSchema})`)
    .join('\n');

  const docBlock = params.documents
    .filter((doc) => Boolean(doc.textContent))
    .map((doc) => `Document "${doc.name}":\n${(doc.textContent ?? '').slice(0, 5000)}`)
    .join('\n\n');

  const activeQuery =
    params.latestPrompt ??
    params.history.filter((m) => m.role === 'user').slice(-1)[0]?.content ??
    '';

  const relevantMemory = searchEpisodicMemory(activeQuery, params.episodicExamples, 5);
  const fewShotBlock = relevantMemory
    .map((ex) => {
      const lessonPart = ex.lesson ? ` | Lesson: "${ex.lesson}"` : '';
      return `Learned Example -> User: "${ex.prompt.slice(0, 120)}" | Tool: ${ex.toolName ?? 'none'}${lessonPart} | Verified: "${ex.verifiedAnswer.slice(0, 160)}"`;
    })
    .join('\n');

  const nodeToolsList = params.webContainerAvailable
    ? [
        '- runNodeScript: {"filename": "script.mjs", "description": "what it does", "code": "Node ESM script", "sampleArgs": {}}',
        '- writeVirtualFile: {"path": "notes.txt", "description": "file purpose", "content": "file text"}',
        '- readVirtualFile: {"path": "notes.txt"}',
        '- listVirtualFiles: {}',
      ]
    : [];

  const combinedMemory = [
    fewShotBlock ? `Relevant episodic memory & lessons:\n${fewShotBlock}` : '',
    params.recalledContext?.trim() ? `Recalled persistent lessons & past research:\n${params.recalledContext.trim().slice(0, 1800)}` : '',
  ].filter(Boolean).join('\n\n');

  const lilyCorePrompt = composeLilyAiSystemPrompt({
    channel: 'local',
    engine: 'local-webgpu',
    hasWebContainer: params.webContainerAvailable,
    activeCustomToolNames: enabledCustomTools.map((t) => t.name),
    userRequest: activeQuery,
    memoryContext: combinedMemory,
    overrides: loadLocalLilyAiOverrides(),
  });

  const systemContent = [
    lilyCorePrompt,
    'Available built-in tools:',
    '- evaluateMath: {"expression": "math expression"}',
    '- searchSessionDocuments: {"query": "search keyword"}',
    '- structureChecklist: {"title": "plan title", "items": ["step 1", "step 2"]}',
    '- createTool: {"name": "toolName", "description": "what it does", "parametersSchema": "JSON schema string", "code": "JS body defining function run(args) { return ...; }", "sampleArgs": {}}',
    'Available Gmail, Drive, Calendar & Tasks tools (reads auto-run; writes require user approval):',
    '- gmail_scan: {"categories": ["promotions"|"old30d"|"spam"|"socialUpdates"|"oldTrash"], "customFilter": "optional query", "maxResults": 40}',
    '- gmail_read: {"messageId": "id", "threadId": "optionalThreadId"}',
    '- gmail_send: {"to": "email@example.com", "subject": "subject", "body": "message text"}',
    '- gmail_reply: {"threadId": "id", "to": "email@example.com", "subject": "Re: ...", "body": "reply text"}',
    '- gmail_draft: {"to": "email@example.com", "subject": "subject", "body": "draft text"}',
    '- gmail_archive / gmail_trash / gmail_delete_trash: {"messageIds": ["id1"], "query": "optional query", "reason": "why"}',
    '- drive_list: {} | drive_search: {"query": "filename or text"} | drive_read_file: {"fileId": "driveFileId"}',
    '- drive_read_backup: {"fileId": "id"} | drive_backup: {"note": "summary"} | drive_delete: {"fileId": "id"}',
    '- calendar_list: {"timeMin": "ISO", "timeMax": "ISO", "query": "optional"} | calendar_create: {"summary": "title", "startIso": "ISO", "endIso": "ISO"} | calendar_update: {"eventId": "id", "summary": "title", "startIso": "ISO"}',
    '- tasks_list: {"showCompleted": false} | tasks_create: {"title": "task", "dueIso": "YYYY-MM-DD"} | tasks_complete: {"taskId": "id", "completed": true}',
    ...nodeToolsList,
    customToolBlock ? `User-approved custom tools:\n${customToolBlock}` : '',
    docBlock ? `Attached text documents:\n${docBlock}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const chatMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemContent },
  ];

  for (const msg of params.history.slice(-8)) {
    const text = (msg.localDraft ?? msg.content).trim();
    if (!text) continue;
    chatMessages.push({ role: msg.role, content: text });
  }

  return chatMessages;
}
