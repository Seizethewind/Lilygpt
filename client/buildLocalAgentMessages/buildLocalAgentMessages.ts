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
  const customToolBlock = params.customTools
    .filter((tool) => tool.enabled)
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

  const systemContent = [
    'You are Lilygpt, a growable local AI assistant focused on chats, text documents, learned lessons, and Workspace tools.',
    'Available built-in tools:',
    '- evaluateMath: {"expression": "math expression"}',
    '- searchSessionDocuments: {"query": "search keyword"}',
    '- structureChecklist: {"title": "plan title", "items": ["step 1", "step 2"]}',
    '- createTool: {"name": "toolName", "description": "what it does", "parametersSchema": "JSON schema string", "code": "JS body defining function run(args) { return ...; }", "sampleArgs": {}}',
    'Available Gmail & Google Drive tools (reads auto-run; sends/trash/delete/backup require user approval):',
    '- gmail_scan: {"categories": ["promotions"|"old30d"|"spam"|"socialUpdates"|"oldTrash"], "customFilter": "optional query (e.g. in:trash older_than:14d)", "maxResults": 40}',
    '- gmail_send: {"to": "email@example.com", "subject": "subject", "body": "message text"}',
    '- gmail_trash: {"messageIds": ["id1"], "query": "older_than:30d -in:trash", "reason": "Move mail older than 30 days to Trash"}',
    '- gmail_delete_trash: {"messageIds": ["id1"], "query": "in:trash older_than:30d", "reason": "Delete Trash messages older than 30 days"} (for active 30d+ mail call gmail_trash immediately after gmail_scan; for Trash call gmail_delete_trash immediately; summarize up to 10 highlights with Subject, From, Date, and Snippet plus the total matched count)',
    '- drive_list: {}',
    '- drive_read_backup: {"fileId": "driveFileId"}',
    '- drive_backup: {"overwriteFileId": "optionalId", "note": "summary"}',
    '- drive_delete: {"fileId": "driveFileId", "fileName": "backup.json"}',
    ...nodeToolsList,
    customToolBlock ? `User-approved custom tools:\n${customToolBlock}` : '',
    'To call a tool, output ONLY a <tool_call>{"name": "...", "arguments": {...}}</tool_call> block and wait for the result.',
    'Apply any relevant Learned Examples and correction lessons carefully so you do not repeat past errors.',
    fewShotBlock ? `Relevant episodic memory & lessons:\n${fewShotBlock}` : '',
    params.recalledContext?.trim()
      ? `Recalled persistent lessons & past research:\n${params.recalledContext.trim().slice(0, 1800)}`
      : '',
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
