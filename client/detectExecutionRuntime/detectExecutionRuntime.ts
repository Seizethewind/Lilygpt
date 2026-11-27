import type { ExecutionRuntimeState } from '../agentTypes/agentTypes.ts';

export function detectExecutionRuntime(): ExecutionRuntimeState {
  const isolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
  return {
    crossOriginIsolated: isolated,
    mode: isolated ? 'webcontainer' : 'worker-fallback',
    status: isolated ? 'ready' : 'fallback',
    detail: isolated ? 'WebContainer Node.js available' : 'Worker Sandbox fallback',
  };
}
