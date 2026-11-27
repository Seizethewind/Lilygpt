import type { ToolExecutionRuntime, VirtualFileEntry } from '../agentTypes/agentTypes.ts';
import { executeSandboxedJsTool } from '../executeSandboxedJsTool/executeSandboxedJsTool.ts';
import { getWebContainerInstance } from '../getWebContainerInstance/getWebContainerInstance.ts';
import { normalizeWorkspacePath } from '../normalizeWorkspacePath/normalizeWorkspacePath.ts';
import { runNodeInWebContainer } from '../runNodeInWebContainer/runNodeInWebContainer.ts';
import { syncVirtualWorkspaceFiles } from '../syncVirtualWorkspaceFiles/syncVirtualWorkspaceFiles.ts';

export async function executeHybridTool(params: {
  name: string;
  code: string;
  args: Record<string, unknown>;
  targetRuntime: ToolExecutionRuntime;
  virtualPath?: string;
}): Promise<{
  outputText: string;
  usedRuntime: 'webcontainer' | 'worker-fallback';
  virtualFiles: VirtualFileEntry[];
}> {
  const wc =
    params.targetRuntime === 'node-webcontainer'
      ? await getWebContainerInstance()
      : null;

  if (wc) {
    if (params.name === 'writeVirtualFile' && params.virtualPath) {
      const safePath = normalizeWorkspacePath(params.virtualPath);
      await wc.fs.writeFile(safePath, params.code);
      return {
        outputText: `Wrote ${safePath} inside WebContainer /workspace.`,
        usedRuntime: 'webcontainer',
        virtualFiles: await syncVirtualWorkspaceFiles(wc),
      };
    }

    const scriptName = params.virtualPath || `${params.name || 'script'}.mjs`;
    const result = await runNodeInWebContainer({
      instance: wc,
      filename: scriptName,
      code: params.code,
      args: params.args,
    });
    return {
      outputText: result.output,
      usedRuntime: 'webcontainer',
      virtualFiles: await syncVirtualWorkspaceFiles(wc),
    };
  }

  const workerResult = await executeSandboxedJsTool(params.code, params.args);
  return {
    outputText:
      typeof workerResult === 'string'
        ? workerResult
        : JSON.stringify(workerResult, null, 2),
    usedRuntime: 'worker-fallback',
    virtualFiles: [],
  };
}
