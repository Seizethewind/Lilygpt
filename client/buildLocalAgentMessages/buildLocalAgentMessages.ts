import type {
  AttachedDocument,
  ChatMessage,
  CustomTool,
  EpisodicExample,
} from '../agentTypes/agentTypes.ts';

export function buildLocalAgentMessages(params: {
  history: ChatMessage[];
  documents: AttachedDocument[];
  customTools: CustomTool[];
  episodicExamples: EpisodicExample[];
  webContainerAvailable: boolean;
}): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const customToolBlock = params.customTools
    .filter((tool) => tool.enabled)
    .map(
      (tool) =>
        `- ${tool.name}: ${tool.description} (parameters: ${tool.parametersSchema})`
    )
    .join('\n');

  const docBlock = params.documents
    .filter((doc) => Boolean(doc.textContent))
    .map(
      (doc) =>
        `Document "${doc.name}":\n${(doc.textContent ?? '').slice(0, 4000)}`
    )
    .join('\n\n');

  const fewShotBlock = params.episodicExamples
    .slice(-3)
    .map(
      (ex) =>
        `Verified Example -> User: "${ex.prompt.slice(0, 120)}" | Tool: ${ex.toolName ?? 'none'} | Answer: "${ex.verifiedAnswer.slice(0, 160)}"`
    )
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
    'You are LilyAigptv0.1.0, a helpful local AI assistant skilled at tool calling.',
    'Available built-in tools:',
    '- evaluateMath: {"expression": "math expression"}',
    '- searchSessionDocuments: {"query": "search keyword"}',
    '- structureChecklist: {"title": "plan title", "items": ["step 1", "step 2"]}',
    '- createTool: {"name": "toolName", "description": "what it does", "parametersSchema": "JSON schema string", "code": "JS body defining function run(args) { return ...; }", "sampleArgs": {}}',
    ...nodeToolsList,
    customToolBlock ? `User-approved custom tools:\n${customToolBlock}` : '',
    'To call a tool, output ONLY a <tool_call>{"name": "...", "arguments": {...}}</tool_call> block and wait for the result.',
    'Use createTool when no existing tool solves a repeatable computation or parsing task.',
    fewShotBlock ? `Verified past examples:\n${fewShotBlock}` : '',
    docBlock ? `Attached session documents:\n${docBlock}` : '',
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
