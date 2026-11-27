import type { PendingToolProposal } from '../agentTypes/agentTypes.ts';

export function createToolProposal(
  toolName: string,
  args: Record<string, unknown>,
  crossOriginIsolated: boolean
): PendingToolProposal {
  if (toolName === 'runNodeScript' || toolName === 'writeVirtualFile') {
    const filename = String(args.filename ?? args.path ?? 'script.mjs');
    return {
      id: `proposal-${Date.now()}`,
      name: toolName === 'writeVirtualFile' ? 'writeVirtualFile' : filename,
      description: String(
        args.description ??
          (toolName === 'writeVirtualFile'
            ? `Write virtual file ${filename} inside /workspace`
            : `Execute Node.js script ${filename}`)
      ),
      parametersSchema: '{"args": "object"}',
      code: String(args.code ?? args.content ?? 'console.log("Hello from LilyAigptv0.1.0");'),
      sampleArgs:
        args.sampleArgs && typeof args.sampleArgs === 'object'
          ? (args.sampleArgs as Record<string, unknown>)
          : {},
      targetRuntime: crossOriginIsolated ? 'node-webcontainer' : 'js-sandbox',
      virtualPath: filename,
      status: 'pending',
    };
  }

  return {
    id: `proposal-${Date.now()}`,
    name: String(args.name ?? 'customTool'),
    description: String(args.description ?? 'Self-created JS tool'),
    parametersSchema: String(args.parametersSchema ?? '{}'),
    code: String(args.code ?? 'function run(args) { return args; }'),
    sampleArgs:
      args.sampleArgs && typeof args.sampleArgs === 'object'
        ? (args.sampleArgs as Record<string, unknown>)
        : {},
    targetRuntime: 'js-sandbox',
    status: 'pending',
  };
}
